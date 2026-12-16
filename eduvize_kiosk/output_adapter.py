"""Full Kiosk parent domain adapter. Shared core owns child and remote authority."""
import copy
import re

APPS = frozenset(('menu','transport','weather','holidays','wisdom','documents','news','school-systems','day-progress','school-calendar','gallery'))
ID = re.compile(r'[a-f0-9]{32}')
KEY = re.compile(r'[a-zA-Z0-9_-]{1,64}')

class InvalidKiosk(ValueError):
    pass

def check_text(v, limit):
    if not isinstance(v,str) or len(v)>limit: raise InvalidKiosk('Invalid kiosk text')
    return v

def validate(payload, presentation=None):
    p=copy.deepcopy(payload)
    if isinstance(p,dict):p.setdefault('screenSaver',{'mode':'off','idleSeconds':0,'prompt':''})
    keys={'title','subtitle','startPage','menuLayout','menuPosition','tileCount','idleSeconds','keyboardMode','defaultApp','showLogo','school','remote','screenSaver','pages'}
    if not isinstance(p,dict) or set(p)!=keys: raise InvalidKiosk('Invalid parent payload')
    check_text(p['title'],100);check_text(p['subtitle'],300);check_text(p['defaultApp'],80)
    if type(p['menuLayout']) is not bool or type(p['showLogo']) is not bool:raise InvalidKiosk('Invalid layout')
    if p['menuPosition'] not in ('left','right','top','bottom'):raise InvalidKiosk('Invalid menu position')
    if type(p['tileCount']) is not int or not 3<=p['tileCount']<=25:raise InvalidKiosk('Invalid tile count')
    if type(p['idleSeconds']) is not int or not 0<=p['idleSeconds']<=3600:raise InvalidKiosk('Invalid idle time')
    saver=p['screenSaver']
    if not isinstance(saver,dict) or set(saver) not in ({'mode','idleSeconds','prompt'},{'mode','idleSeconds','prompt','mediaId'},{'mode','idleSeconds','prompt','mediaIds'}):raise InvalidKiosk('Invalid screen saver')
    if saver['mode'] not in ('off','image','video') or type(saver['idleSeconds']) is not int or not 0<=saver['idleSeconds']<=86400:raise InvalidKiosk('Invalid screen saver timing')
    check_text(saver['prompt'],160)
    if saver['mode']=='off' and ('mediaId' in saver or 'mediaIds' in saver or saver['idleSeconds']!=0):raise InvalidKiosk('Invalid disabled screen saver')
    if saver['mode']!='off' and saver['idleSeconds']<5:raise InvalidKiosk('Screen saver delay too short')
    if 'mediaId' in saver and (not isinstance(saver['mediaId'],str) or not ID.fullmatch(saver['mediaId'])):raise InvalidKiosk('Invalid screen saver media')
    if 'mediaIds' in saver and (not isinstance(saver['mediaIds'],dict) or set(saver['mediaIds'])!={'landscape','portrait'} or any(not isinstance(v,str) or not ID.fullmatch(v) for v in saver['mediaIds'].values())):raise InvalidKiosk('Invalid screen saver media')
    if p['keyboardMode'] not in ('auto','touch','web'):raise InvalidKiosk('Invalid keyboard')
    if p['remote'] is not None and p['remote']!={'mode':'publication-pair-v1'}:raise InvalidKiosk('Private/invalid remote binding')
    allowed_school={'name','motto','description','address','phone','email','website','director','officeHours','ico','additionalInfo'}
    if not isinstance(p['school'],dict) or set(p['school'])-allowed_school:raise InvalidKiosk('Invalid school data')
    for value in p['school'].values():check_text(value,4000)
    if not isinstance(p['pages'],list) or not 1<=len(p['pages'])<=100:raise InvalidKiosk('Invalid pages')
    page_ids=[];button_ids=[];count=0
    for page in p['pages']:
        if not isinstance(page,dict) or set(page)!={'id','title','subtitle','buttons'}:raise InvalidKiosk('Invalid page')
        if not isinstance(page['id'],str) or not KEY.fullmatch(page['id']):raise InvalidKiosk('Invalid page ID')
        page_ids.append(page['id']);check_text(page['title'],100);check_text(page['subtitle'],300)
        if not isinstance(page['buttons'],list):raise InvalidKiosk('Invalid buttons')
        for b in page['buttons']:
            if not isinstance(b,dict):raise InvalidKiosk('Invalid button')
            common={'id','label','icon'}
            if not isinstance(b.get('id'),str) or not KEY.fullmatch(b['id']):raise InvalidKiosk('Invalid button ID')
            button_ids.append(b['id']);count+=1
            check_text(b.get('label'),100);check_text(b.get('icon'),80)
            if b.get('type')=='page':
                if set(b)!=common|{'type','pageId'}:raise InvalidKiosk('Invalid page action')
            elif b.get('type')=='child-output':
                if set(b)!=common|{'type','childOutputId','appId'} or b['appId'] not in APPS or not isinstance(b['childOutputId'],str) or not ID.fullmatch(b['childOutputId']):raise InvalidKiosk('Invalid child request')
            elif b.get('type')=='documents-library':
                if set(b)!=common|{'type'}:raise InvalidKiosk('Invalid documents library action')
            elif b.get('type')=='external':
                if set(b)!=common|{'type','url','policyId'}:raise InvalidKiosk('Invalid external action')
                from urllib.parse import urlsplit
                raw=b['url']
                if not isinstance(raw,str) or len(raw)>2048 or any(ord(ch)<33 or ord(ch)==127 or ch=='\\' for ch in raw):raise InvalidKiosk('Invalid external URL')
                try:
                    u=urlsplit(raw)
                    allowed=u.scheme=='https' and bool(u.hostname) and not u.username and not u.password and not u.fragment and u.port in (None,443)
                except (ValueError,TypeError,AttributeError):
                    raise InvalidKiosk('Invalid external URL') from None
                if not allowed:raise InvalidKiosk('Invalid external URL')
                if not isinstance(b['policyId'],str) or not re.fullmatch('[a-z0-9-]{1,80}',b['policyId']):raise InvalidKiosk('Invalid external policy')
            else:raise InvalidKiosk('Unsupported button')
    if len(set(page_ids))!=len(page_ids) or 'home' not in page_ids or p['startPage'] not in page_ids:raise InvalidKiosk('Invalid page graph')
    if len(set(button_ids))!=len(button_ids) or count>1000:raise InvalidKiosk('Duplicate buttons')
    for page in p['pages']:
        for b in page['buttons']:
            if b['type']=='page' and b['pageId'] not in page_ids:raise InvalidKiosk('Missing page')
    return p

def make_prepare(bind_children, approve_external, bind_remote, check_documents):
    """Callbacks are the single shared core's authorized prepare context, never public request fields."""
    if not all(callable(f) for f in (bind_children,approve_external,bind_remote,check_documents)):raise TypeError('Explicit shared core bindings required')
    def prepare(actor,payload,connection,context):
        if context.school_id!=actor.school or not isinstance(context.profile_id,str) or not ID.fullmatch(context.profile_id) or not isinstance(context.output_id,str) or not ID.fullmatch(context.output_id):raise InvalidKiosk('Verified parent prepare context required')
        value=validate(payload)
        requests=[copy.deepcopy(b) for p in value['pages'] for b in p['buttons'] if b['type']=='child-output']
        bindings=bind_children(actor,requests,connection,context)
        if not isinstance(bindings,dict) or set(bindings)!={b['id'] for b in requests}:raise InvalidKiosk('Incomplete child binding')
        for page in value['pages']:
            for b in page['buttons']:
                if b['type']=='child-output':
                    ref=bindings[b['id']]
                    # Several distinct buttons may intentionally open one
                    # published child. The button IDs remain unique.
                    if not isinstance(ref,str) or not ID.fullmatch(ref):raise InvalidKiosk('Invalid reference')
                    b['refId']=ref;del b['childOutputId']
                elif b['type']=='external':
                    if approve_external(actor,b['url'],b['policyId'],connection,context) is not True:raise InvalidKiosk('Unapproved external policy')
                elif b['type']=='documents-library':
                    check_documents(actor)
                    b['publicProfile']=context.profile_id
        if value['remote'] is not None and bind_remote(actor,connection,context) is not True:raise InvalidKiosk('Remote publication binding unavailable')
        return value,[]
    return prepare

def get_output_adapters(*,bind_children=None,approve_external=None,bind_remote=None,check_documents=None):
    # No installation by default until shared core provides verified parent/profile prepare context.
    from eduvize_admin.output_registry import Adapter
    return {'kiosk':Adapter(validate,'/eduvize-kiosek/index.html',
       prepare_scoped=make_prepare(bind_children,approve_external,bind_remote,check_documents))}
