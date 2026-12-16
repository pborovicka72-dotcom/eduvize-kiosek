#!/usr/bin/env python3
"""Read-only, fixed-origin school website view for the TEST kiosk iframe."""
from html import escape
from html.parser import HTMLParser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urljoin, urlsplit, urlunsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler
import re

ORIGIN = 'https://www.zskomtu.cz'
PREFIX = '/kiosk-web/zskomtu'
LIMIT = 8 * 1024 * 1024


def local_url(value, base=ORIGIN + '/'):
    if not value or value.startswith(('#', 'data:', 'mailto:', 'tel:', 'javascript:')):
        return value
    url = urlsplit(urljoin(base, value))
    if url.scheme != 'https' or url.netloc.lower() != 'www.zskomtu.cz':
        return value
    return PREFIX + (url.path or '/') + (('?' + url.query) if url.query else '') + (('#' + url.fragment) if url.fragment else '')


class Rewrite(HTMLParser):
    def __init__(self, base):
        super().__init__(convert_charrefs=False)
        self.parts = []
        self.base = base

    def handle_starttag(self, tag, attrs):
        self.parts.append('<' + tag + self.attrs(attrs) + '>')

    def handle_startendtag(self, tag, attrs):
        self.parts.append('<' + tag + self.attrs(attrs) + '/>')

    def attrs(self, attrs):
        result = ''
        for name, value in attrs:
            if value is None:
                result += ' ' + name
                continue
            if name in ('href', 'src', 'action', 'poster'):
                value = local_url(value, self.base)
            elif name == 'srcset':
                value = ', '.join(local_url(part.strip().split(' ')[0], self.base) + (' ' + ' '.join(part.strip().split(' ')[1:]) if ' ' in part.strip() else '') for part in value.split(','))
            elif name == 'target' and value == '_blank':
                value = '_self'
            result += ' ' + name + '="' + escape(value, quote=True) + '"'
        return result

    def handle_endtag(self, tag): self.parts.append('</' + tag + '>')
    def handle_data(self, data): self.parts.append(data)
    def handle_entityref(self, name): self.parts.append('&' + name + ';')
    def handle_charref(self, name): self.parts.append('&#' + name + ';')
    def handle_comment(self, data): self.parts.append('<!--' + data + '-->')
    def handle_decl(self, data): self.parts.append('<!' + data + '>')


class SameHostRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, msg, headers, newurl):
        target = urlsplit(newurl)
        if target.scheme != 'https' or target.netloc.lower() != 'www.zskomtu.cz':
            raise ValueError('Cross-origin redirect rejected')
        return super().redirect_request(request, fp, code, msg, headers, newurl)


opener = build_opener(SameHostRedirect)


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = urlsplit(self.path)
        if not path.path.startswith(PREFIX + '/') or '..' in path.path.split('/'):
            self.send_error(404)
            return
        upstream = ORIGIN + path.path[len(PREFIX):] + (('?' + path.query) if path.query else '')
        try:
            with opener.open(Request(upstream, headers={'User-Agent': 'EduvizeKioskWeb/1.0', 'Accept': self.headers.get('Accept', '*/*')}), timeout=12) as response:
                content_type = response.headers.get('Content-Type', 'application/octet-stream')
                length = int(response.headers.get('Content-Length') or 0)
                if length > LIMIT:
                    self.send_error(413)
                    return
                body = response.read(LIMIT + 1)
                if len(body) > LIMIT:
                    self.send_error(413)
                    return
                if 'text/html' in content_type:
                    parser = Rewrite(upstream)
                    parser.feed(body.decode('utf-8', 'replace'))
                    html = ''.join(parser.parts)
                    html = html.replace('</head>', '<style id="edu-kiosk-cookie-bar">#cookies-bar,#cookies-settings{display:none!important}</style></head>', 1)
                    body = html.encode('utf-8')
                    content_type = 'text/html; charset=utf-8'
                elif 'text/css' in content_type:
                    css = body.decode('utf-8', 'replace')
                    css = re.sub(r'url\((\s*["\']?)(/[^)"\']+)(["\']?\s*)\)', lambda m: 'url(' + m.group(1) + local_url(m.group(2)) + m.group(3) + ')', css)
                    body = css.encode('utf-8')
                    content_type = 'text/css; charset=utf-8'
                self.send_response(200)
                self.send_header('Content-Type', content_type)
                self.send_header('Content-Length', str(len(body)))
                # HTML follows the school's current content. Versioned and
                # unversioned assets may be reused briefly during navigation.
                static_asset = not ('text/html' in content_type) and content_type.split(';', 1)[0].strip() in {
                    'text/css', 'text/javascript', 'application/javascript',
                    'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml',
                    'font/woff', 'font/woff2', 'application/font-woff',
                }
                self.send_header('Cache-Control', 'private, max-age=300' if static_asset else 'no-store')
                self.send_header('Content-Security-Policy', "default-src https: data: blob:; style-src https: data: 'unsafe-inline'; script-src https: 'unsafe-inline'; form-action 'none'; base-uri 'none'; object-src 'none'")
                self.send_header('X-Content-Type-Options', 'nosniff')
                self.end_headers()
                self.wfile.write(body)
        except Exception as error:
            self.send_error(502, str(error)[:100])

    def do_POST(self): self.send_error(405)
    def log_message(self, fmt, *args): pass


if __name__ == '__main__':
    ThreadingHTTPServer(('127.0.0.1', 8120), Handler).serve_forever()
