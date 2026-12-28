"""Construct the 20-bit three-load certificate, with exact integer checks."""
from __future__ import annotations

from argparse import ArgumentParser
from hashlib import sha256
from math import lcm
from pathlib import Path
import json
import os

from .oracle import Oracle,require
from .rounded import SHAPE,corners,equilibrate,integers,predict,responses
from .rounded_outputs import DATA,FORCES,check_outputs,presentations
from .rounded_verify import DATA as PRIMARY


def generate(bits=20):
    model = Oracle(*SHAPE)
    require(model.build().f == FORCES[0] and model.obs == (146,64),'wrong load coordinates')
    ids = corners(model)
    basis = responses(model,ids,FORCES)
    choice = None
    scale = 1<<bits
    work = []
    for i,load in enumerate(FORCES):
        choice,u,_,single = predict(model,ids,basis=basis,index=i,chosen=choice)
        primal = integers(u,scale)
        den,blocks,peak = equilibrate(model,ids,choice,primal,single,scale,load)
        work.append((primal,den,blocks,peak))
    denominator = lcm(1000,scale,*(d for _,d,_,_ in work))
    fields = []
    for load,(primal,den,blocks,_) in zip(FORCES,work,strict=True):
        fields.append({'load':[list(row) for row in load.items()],
                       'primal':[x*(denominator//scale) for x in primal],
                       'cubes':[[x*(denominator//den) for x in row] for row in blocks]})
    data = {'choice':list(choice),'denominator':denominator,'fields':fields,'bits':bits}
    data['certificate'] = check_outputs(data)
    return data


def compare_primary(data):
    orig = json.loads(PRIMARY.read_text())
    d = data['denominator']
    first = data['fields'][0]
    require(orig['choice'] == data['choice'],'different candidate')
    require(all(x*orig['trial_denominator']==y*d
                for x,y in zip(first['primal'],orig['primal'],strict=True)),'primary trial changed')
    for row,old in zip(first['cubes'],orig['cubes'],strict=True):
        require(all(x*orig['dual_denominator']==y*d for x,y in zip(row,old,strict=True)),
                'primary dual altered')


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--write',type=Path,help='write to a fresh path')
    parser.add_argument('--bits',type=int,default=20)
    args = parser.parse_args()
    os.sched_setaffinity(0,{max(os.sched_getaffinity(0))})
    os.nice(19-os.nice(0))
    data = generate(args.bits)
    if args.bits==20:
        compare_primary(data)
    encoded = (json.dumps(data,separators=(',',':'))+'\n').encode()
    if args.write:
        with args.write.open('xb') as f:
            f.write(encoded)
    elif args.bits==20 and DATA.exists():
        require(DATA.read_bytes()==encoded,'generated witness changed')
    print(json.dumps({'sha256':sha256(encoded).hexdigest(),'bytes':len(encoded),
                      'common_denominator':data['denominator'],
                      'display':presentations(data['certificate'])},indent=2))


if __name__ == '__main__':
    main()
