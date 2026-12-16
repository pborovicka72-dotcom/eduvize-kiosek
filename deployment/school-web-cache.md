# TEST kiosk school website cache

The TEST Caddyfile at `/etc/caddy/Caddyfile` uses a deferred `Cache-Control: no-store` header for normal application pages. Keep HTML fresh, but exempt static assets under the fixed-origin school website proxy so that the proxy's `private, max-age=300` header reaches the browser:

```caddy
@testNonStatic {
    not path_regexp ^/kiosk-web/zskomtu/.*\.(?:css|js|png|jpg|jpeg|webp|gif|svg|woff|woff2)$
}
header @testNonStatic {
    Cache-Control "no-store"
    defer
}
```

This matcher belongs inside the `test.skola.eduvize.cz` site block only. Validate with `caddy validate` and verify that proxy HTML has `no-store` while `/kiosk-web/zskomtu/dist/css/screen.css` has `private, max-age=300`.
