"""Use only in a fresh, disposable extracted chat starter after pnpm install."""
import json, subprocess, sys
from pathlib import Path
assert not Path('.git').exists()
patch = Path(__file__).resolve().parents[1]/'bench/follow/tests.patch'
test = Path('tools/db/http.test.mjs')
repo = Path('packages/orders/src/infrastructure/createOrders.ts')
assert subprocess.check_output(['git', 'apply', '--numstat', patch],text=True).split()[-1:] == [str(test)]
original, code = test.read_text(), repo.read_text()
comparison = '      existing.original_amount_cents !== originalAmountCents ||\n'
assert code.count(comparison) == 1
rows = []
try:
    subprocess.run(['git','apply',patch],check=True)
    edit = test.read_text()
    fix = edit.replace('...input, amountCents: 117 }, 409','...input, amountCents: 116 }, 409')
    assert fix != edit
    for name,src in [('original',original),('proposed',edit),('fixed',fix)]:
        test.write_text(src)
        for omit in (False, True):
            repo.write_text(code.replace(comparison,'') if omit else code)
            run = subprocess.run(['node','--run','test:http'],stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,timeout=75)
            fail = omit and name != 'proposed'
            lines = [s for s in run.stdout.splitlines() if any(t in s for t in ['ℹ tests','ℹ fail','ℹ pass','✖ rejects different inputs','200 !== 409'])]
            row = dict(name=name,omittedComparison=omit,exit=run.returncode,excerpt=lines)
            print(row,file=sys.stderr,flush=True)
            assert run.returncode == int(fail) and (not fail or '✖ rejects different inputs' in run.stdout),run.stdout[-1500:]
            rows.append(row)
finally:
    repo.write_text(code)
    test.write_text(original)
    subprocess.run(['node','--run','build'],check=True,stdout=subprocess.DEVNULL)
print(json.dumps(rows,ensure_ascii=False,indent=2))
