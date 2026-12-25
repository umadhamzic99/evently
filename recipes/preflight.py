# One pre-flight for everything. Sends nothing.
# Usage: python preflight.py recipe.json [instance.json] [--today YYYY-MM-DD] | python preflight.py --selftest
# Checks: schema, references (plugin names, segments, sessions, roles), templates and placeholders, group/list rule, instance fit.
# With an instance it also prints the dated schedule and what each step would do.
import json, os, re, sys
from datetime import datetime, timedelta, date
from zoneinfo import ZoneInfo
from jsonschema import Draft202012Validator as V

PH = re.compile(r'\{\{\s*([^{}]+?)\s*\}\}')  # {{Column Header}} or {{event.name}}
REL = re.compile(r'^(start|end|deadline|session:([a-z0-9-]+?))([+-])(\d+)([mhdw])$')
UNIT = {'m': 'minutes', 'h': 'hours', 'd': 'days', 'w': 'weeks'}

def load(f): return json.load(open(f))
def placeholders(text): return set(PH.findall(text))
def company():
    d = {'avoidNonWorkingDays': True, 'graceHours': 24, 'timezone': 'Europe/London', 'holidays': []}
    return {**d, **load('company.json')} if os.path.exists('company.json') else d

# ---- time -------------------------------------------------------------------
def at_time(d, hhmm):
    h, m = map(int, hhmm.split(':'))
    return datetime(d.year, d.month, d.day, h, m)

def resolve(rel, recipe, inst, time=None):
    anchor, sid, sign, n, unit = REL.match(rel).groups()
    st = inst.get('startTime', '09:00')
    if anchor in ('start', 'end', 'deadline'):
        key = {'start': 'start', 'end': 'end', 'deadline': 'registrationDeadline'}[anchor]
        base = at_time(date.fromisoformat(inst[key]), st)
    else:
        s = next(x for x in recipe['sessions'] if x['id'] == sid)
        base = resolve(s['at'], recipe, inst)
        base = at_time(base.date(), inst.get('sessions', {}).get(sid, {}).get('time', st))
    out = base + timedelta(**{UNIT[unit]: int(n) * (1 if sign == '+' else -1)})
    return at_time(out.date(), time) if time else out

def direction(rel):
    _, _, sign, n, _ = REL.match(rel).groups()
    return 0 if int(n) == 0 else (1 if sign == '+' else -1)

def shift_off_days(d, direction, holidays=()):
    # before its anchor -> earlier (never late); after its anchor -> later; on the anchor itself -> keep
    while direction and (d.weekday() >= 5 or d.date().isoformat() in holidays): d += timedelta(days=direction)
    return d

def preview(recipe, inst, today, co):
    rows = []
    for s in recipe['steps']:
        ov = inst.get('stepOverrides', {}).get(s['id'], {})
        when = resolve(s['at'], recipe, inst, s.get('time'))
        if co['avoidNonWorkingDays']: when = shift_off_days(when, direction(s['at']), co['holidays'])
        mode = ov.get('mode', s.get('mode', 'approve'))
        if ov.get('skip'): status = 'skipped for this event'
        elif when >= today: status = 'scheduled'
        elif today - when > timedelta(hours=co['graceHours']): status = f"OVERDUE -> {s.get('ifLate', 'ask')}"
        else: status = 'due now'
        rows.append((when, s['id'], s.get('to', 'all'), s['do'], mode, status))
    return sorted(rows)

# ---- checks -----------------------------------------------------------------
def manifests():
    import glob
    return [load(f) for f in glob.glob('plugins/*.json')]  # parked/ is not installed

def installed_writes(): return {w for m in manifests() for w in m.get('writes', [])}
def installed_kinds(): return {m['id']: m['kind'] for m in manifests()}  # plugin id -> kind

def default_loader(tid): return open(f'templates/{tid}.txt').read()

def check(recipe, load_template=default_loader, writers=None, roles=None, kinds=None):  # roles: names from the instance; None = no instance, role.* not checked
    writers = installed_writes() if writers is None else writers
    kinds = installed_kinds() if kinds is None else kinds
    errs, columns = [e.message for e in V(load('recipe.schema.json')).iter_errors(recipe)], set()
    steps = recipe.get('steps', [])
    ids = [x['id'] for x in steps]
    segs = {s['id']: s.get('source', 'registration') for s in recipe['audience'].get('segments', [])}
    sess = {x['id'] for x in recipe.get('sessions', [])}
    ok = {'event.name', 'event.start', 'event.end'} | {f'session.{i}.{f}' for i in sess for f in ('date', 'time', 'location')} | {f'role.{r}' for r in roles or ()} | {f"survey.{x['id']}" for x in recipe.get('surveys', [])}
    errs += [f'duplicate step id {i}' for i in set(ids) if ids.count(i) > 1]
    svs = {x['id']: x for x in recipe.get('surveys', [])}
    if any(x.get('identified') for x in svs.values()) and 'responded' not in writers:
        errs.append("identified survey needs a plugin that records 'responded' (identified_surveys)")
    for g in recipe['audience'].get('segments', []):
        if g.get('source') != 'pending': continue
        if g.get('of') not in segs: errs.append(f"{g['id']}: pending list is based on unknown list {g.get('of')}")
        elif segs[g['of']] in ('group_address', 'pending'): errs.append(f"{g['id']}: cannot follow up a {segs[g['of']]}; use a list")
        kind, _, ref = g.get('waitingFor', '').partition('.')
        if kind != 'survey': errs.append(f"{g['id']}: unknown waitingFor '{g.get('waitingFor')}' (only survey.<id>)"); continue
        if 'responded' not in writers: errs.append(f"{g['id']}: needs a plugin that records 'responded'")
        if not svs.get(ref, {}).get('identified'): errs.append(f"{g['id']}: survey '{ref}' must be identified to follow up")
    # rule 2: every name a recipe uses must have a manifest ('registration' is built in, rule 12)
    errs += [f"{g['id']}: source '{g.get('source')}' has no plugin installed" for g in recipe['audience'].get('segments', []) if g.get('source', 'registration') not in ('registration', *[k for k, v in kinds.items() if v == 'source'])]
    errs += [f"{x['id']}: action '{x['do']}' has no plugin installed" for x in steps if kinds.get(x['do']) != 'action']
    pseudo = []  # sign-up messages are checked like steps sent to that list
    for g in recipe['audience'].get('segments', []):
        if g.get('messages') and g.get('source') != 'registration': errs.append(f"{g['id']}: messages only work on a registration list")
        pseudo += [{'id': f"{g['id']}.{ev}", 'at': 'start+0d', 'do': 'send_email', 'to': g['id'], 'with': {'template': tid}} for ev, tid in g.get('messages', {}).items()]
    for st in steps + pseudo:
        to = st.get('to', 'all')
        if to != 'all' and to not in segs: errs.append(f"{st['id']}: unknown segment {to}")
        m = re.match(r'^session:([a-z0-9-]+?)[+-]\d+[mhdw]$', st['at'])
        if m and m.group(1) not in sess: errs.append(f"{st['id']}: unknown session in {st['at']}")
        tid = st.get('with', {}).get('template')
        if st['do'] != 'send_email' or not tid: continue
        try: text = load_template(tid)
        except FileNotFoundError: errs.append(f"{st['id']}: template '{tid}' not found"); continue
        used = placeholders(text)
        if re.search(r'\{\{|\}\}', PH.sub('', text)): errs.append(f"{st['id']}: template '{tid}' has a broken placeholder (stray braces)")
        targets = [k for k, v in segs.items() if v not in ('group_address', 'pending')] if to == 'all' else [to]  # 'all' = every list; groups and follow-up lists must be named
        shared = [t for t in targets if segs.get(t) == 'group_address']
        for p in sorted(used):
            if '.' in p:  # system value: event.*, session.*, role.*
                if p not in ok and not (roles is None and p.startswith('role.')): errs.append(f"{st['id']}: '{p}' is not available in this recipe")
            elif shared: errs.append(f"{st['id']}: '{p}' is a column (personal) but this step goes to group {shared}: one shared message, no names")
            else: columns.add(p)  # a column header in the list this step sends to; headers cannot contain a dot
    return errs, columns

def check_instance(recipe, inst):
    errs = [e.message for e in V(load('instance.schema.json')).iter_errors(inst)]
    if inst['recipe'] != recipe['id']: errs.append('instance names a different recipe')
    errs += [f'unknown session {k}' for k in inst.get('sessions', {}) if k not in {s['id'] for s in recipe.get('sessions', [])}]
    errs += [f'unknown step {k}' for k in inst.get('stepOverrides', {}) if k not in {s['id'] for s in recipe['steps']}]
    try: ZoneInfo(inst.get('timezone', company()['timezone']))
    except Exception: errs.append(f"unknown time zone {inst.get('timezone')}")
    return errs

def selftest():
    assert placeholders('Hi {{ First name }} {{event.name}}') == {'First name', 'event.name'}
    r = {'audience': {'segments': [{'id': 'g', 'source': 'group_address'}]}, 'steps': [
         {'id': 'a', 'at': 'start-1d', 'do': 'send_email', 'to': 'g', 'with': {'template': 't'}}], 'sessions': []}
    assert check(r, lambda t: 'Hi {{First name}}')[0], 'group + personal must fail'
    assert not [e for e in check(r, lambda t: 'Hi all, {{event.name}}')[0] if 'not available' in e or 'group' in e]
    assert [e for e in check(r, lambda t: '{{nope.x}}')[0] if 'not available' in e], 'unknown placeholder must fail'
    assert [e for e in check(r, lambda t: 'Hi {{First')[0] if 'broken' in e], 'stray braces must fail'
    assert not [e for e in check(r, lambda t: 'Hi all, {{role.organiser}}', roles={'organiser'})[0] if 'not available' in e], 'role from instance must work'
    assert [e for e in check(r, lambda t: 'Hi all, {{role.organiser}}', roles=set())[0] if 'not available' in e], 'role missing from instance must fail'
    assert not [e for e in check(r, lambda t: 'Hi all, {{role.organiser}}')[0] if 'not available' in e], 'no instance: roles not checked'
    r2 = {**r, 'audience': {'segments': [{'id': 'g', 'source': 'sheet_list'}]}}
    assert check(r2, lambda t: 'Hi {{First name}} {{event.name}}')[1] == {'First name'}, 'columns = bare placeholders'
    r3 = {**r2, 'surveys': [{'id': 'x', 'form': 'f'}]}
    assert not [e for e in check(r3, lambda t: '{{survey.x}}')[0] if 'not available' in e], 'declared survey must work'
    assert [e for e in check(r3, lambda t: '{{survey.y}}')[0] if 'not available' in e], 'undeclared survey must fail'
    r4 = {**r3, 'audience': {'segments': [{'id': 'l', 'source': 'sheet_list'}, {'id': 'p', 'source': 'pending', 'of': 'l', 'waitingFor': 'survey.x'}]}}
    assert [e for e in check(r4, lambda t: 'hi', writers=set())[0] if "records 'responded'" in e], 'pending needs a writer plugin'
    r4['surveys'][0]['identified'] = True
    assert not [e for e in check(r4, lambda t: 'hi', writers={'responded'})[0] if 'responded' in e or 'pending' in e], 'identified survey + writer must pass'
    assert [e for e in check(r, lambda t: 'hi', kinds={})[0] if 'no plugin installed' in e], 'unknown plugin id must fail'
    r6 = {**r, 'audience': {'segments': [{'id': 'g', 'source': 'nope'}]}}
    assert [e for e in check(r6, lambda t: 'hi')[0] if "source 'nope'" in e], 'unknown source must fail'
    r4['steps'] = r4['steps'] + [{'id': 'p', 'at': 'start+0d', 'do': 'send_email', 'to': 'p', 'with': {'template': 't'}}]
    r4['audience']['segments'][1]['waitingFor'] = 'reply.a'
    assert [e for e in check(r4, lambda t: 'hi', writers={'responded'})[0] if 'unknown waitingFor' in e], 'reply.* is parked'
    r5 = {'audience': {'segments': [{'id': 'a', 'source': 'sheet_list', 'messages': {'registered': 't'}}]}, 'steps': [], 'sessions': []}
    assert [e for e in check(r5, lambda t: 'hi')[0] if 'registration list' in e], 'messages need a registration list'
    rr = {'sessions': [{'id': 'workshop-2', 'at': 'start+14d'}]}
    i = {'start': '2027-03-02', 'end': '2027-04-13', 'startTime': '09:30', 'sessions': {'workshop-2': {'time': '13:00'}}}
    assert resolve('start-14d', rr, i) == datetime(2027, 2, 16, 9, 30)
    assert resolve('session:workshop-2-2d', rr, i) == datetime(2027, 3, 14, 13, 0)
    sun, sat, fri = datetime(2027, 3, 14, 13), datetime(2027, 3, 13, 13), datetime(2027, 3, 12, 13)
    assert shift_off_days(sun, -1) == fri and shift_off_days(sat, 1) == datetime(2027, 3, 15, 13)
    assert shift_off_days(sun, 0) == sun and shift_off_days(fri, 1) == fri
    hol = {'2027-03-26', '2027-03-29'}  # Good Friday, Easter Monday
    assert shift_off_days(datetime(2027, 3, 26, 9), -1, hol) == datetime(2027, 3, 25, 9)  # holiday -> Thursday before
    assert shift_off_days(datetime(2027, 3, 27, 9), 1, hol) == datetime(2027, 3, 30, 9)   # Sat -> skips Sun and Easter Monday -> Tue
    assert direction('start-0d') == 0 and direction('end+1d') == 1 and direction('session:x-2d') == -1
    print('selftest OK')

if __name__ == '__main__':
    if '--selftest' in sys.argv: selftest(); sys.exit()
    args = [a for a in sys.argv[1:] if a.endswith('.json')]
    recipe = load(args[0]); inst = load(args[1]) if len(args) > 1 else None
    errs, cols = check(recipe, roles=set(inst.get('roles', {})) if inst else None)
    if inst: errs += check_instance(recipe, inst)
    print(args[0], 'OK' if not errs else 'FAILED')
    for e in errs: print('  ERROR', e)
    if cols: print('  Sheet columns needed:', ', '.join(sorted(cols)))
    if inst and not errs:
        today = datetime.fromisoformat(sys.argv[sys.argv.index('--today') + 1]) if '--today' in sys.argv else datetime.now()
        print(f"{inst['name']}  [{inst['status']}]  times are wall-clock in {inst.get('timezone', company()['timezone'])}  as of {today:%Y-%m-%d}")
        for w, sid, to, do, mode, status in preview(recipe, inst, today, company()):
            print(f'{w:%a %d %b %H:%M}  {sid:<18} {do:<14} to {to:<9} {mode:<8} {status}')
        for g in recipe['audience'].get('segments', []):
            for ev, tid in g.get('messages', {}).items(): print(f"on sign-up  {g['id']}.{ev:<11} send_email      template {tid} (auto after go-live review)")
    sys.exit(1 if errs else 0)
