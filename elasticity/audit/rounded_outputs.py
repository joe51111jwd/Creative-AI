"""Pure-integer verification of a three-load, four-output beam certificate."""
from __future__ import annotations

from argparse import ArgumentParser
from fractions import Fraction as F
from math import isqrt
from pathlib import Path
import json

from .rounded_verify import CELLS,CUBES,FORCE,FORMS,N,apply,dofs,require,support,tie,vec

FORCES = (FORCE,{146:60},{64:60})
DATA = Path(__file__).with_name('rounded_three.json')


def dot(x,y):
    return sum(a*b for a,b in zip(x,y,strict=True))


def ceiling_sqrt(num,den=1):
    require(num>=0 and den>0,'invalid radius')
    a = isqrt(num//den)
    return a if a*a*den==num else a+1


def moment(forms,x):
    """von Mises to the fourth power of the unscaled midpoint numerator."""
    values = [sum(x[i]*s for i,s in op) for _,op in forms]
    tr,a,b,c,d,e,f = values
    require(tr == a+b+c,'wrong trace convention')
    vm2 = 2*((a-b)**2+(b-c)**2+(c-a)**2)+3*(d*d+e*e+f*f)
    return vm2**2


def zeros():
    return [[0]*3 for _ in range(3)]


def check_one(data,choice):
    dropped = dict(zip(CELLS,choice,strict=True))
    D = data['denominator']
    require(type(D) is int and D>0 and D%1000 == 0,'bad common denominator')
    require(len(data['fields']) == 3,'three fields required')
    primals,duals = [],[]
    for record,source in zip(data['fields'],FORCES,strict=True):
        primal = vec(record['primal'],N)
        cubes = record['cubes']
        require(len(cubes)==30,'missing cube record')
        require(record['load'] == [list(r) for r in source.items()],'wrong load')
        primals.append(primal)
        duals.append([vec(row,24) for row in cubes])
    total = [[0]*N for _ in range(3)]
    center = zeros()
    gap = zeros()
    effort = zeros()
    M = (2*D//1000)**4
    for i in range(3):
        for j in range(3):
            center[i][j] = D*(sum(w*primals[i][k] for k,w in FORCES[j].items())+
                              sum(w*primals[j][k] for k,w in FORCES[i].items()))
    for c,origin in enumerate(CUBES):
        ids = dofs(origin)
        x = [[0 if j is None else v[j] for j in ids] for v in primals]
        y = [rows[c] for rows in duals]
        for row in y:
            require(all(j is not None or m==0 for j,m in zip(ids,row,strict=True)),
                    'nonzero value at clamp')
        e = [[a-b for a,b in zip(v,w,strict=True)] for v,w in zip(y,x,strict=True)]
        mid = [a+b for a,b in zip(x[0],y[0],strict=True)]
        Px,Py,Pe = [[[0]*24 for _ in range(3)] for _ in range(3)]
        for k,tet in enumerate(FORMS):
            if k == dropped.get(c):
                continue
            M += moment(tet,mid)
            for i in range(3):
                apply(tet,x[i],Px[i])
                apply(tet,y[i],Py[i])
                apply(tet,e[i],Pe[i])
        for i in range(3):
            for k,j in enumerate(ids):
                if j is not None:
                    total[i][j] += Py[i][k]
            for j in range(3):
                center[i][j] -= dot(x[i],Px[j])
                effort[i][j] += dot(y[i],Py[j])
                gap[i][j] += dot(e[i],Pe[j])
    for i,f in enumerate(FORCES):
        require(total[i] == [D*f.get(j,0) for j in range(N)],'dual force mismatch')
        require(gap[i][i] >= 0,'negative energy')
        for j in range(3):
            require(center[i][j]+gap[i][j] == effort[i][j], 'broken energy identity')
    denominator = 60*D*D
    bounds = [[center[0][0],effort[0][0],denominator]]
    roots = []
    for j in (1,2):
        radius = ceiling_sqrt(gap[0][0]*gap[j][j])
        roots.append(radius)
        midpoint = 2*center[0][j]+gap[0][j]
        bounds.append([midpoint-radius,midpoint+radius,2*denominator])
    root = isqrt(isqrt(M))
    high = root+int(root**4 != M)
    radius = ceiling_sqrt(3*gap[0][0],10)
    bounds.append([max(0,root-radius),high+radius,2*D])
    return {'linear_numerators':center,'gap_numerators':gap,'effort_numerators':effort,
            'moment_numerator':M,'midpoint_roots':[root,high],'point_radii':roots,
            'stress_radius':radius,'bounds':bounds}


def check_outputs(data):
    support()
    choice = vec(data['choice'],4)
    require(all(0<=i<6 for i in choice),'bad choice')
    result = check_one(data,choice)
    require(check_one(data,tie(choice)) == result,'tied element altered a bound')
    if 'certificate' in data:
        require(result == data['certificate'],'supplied arithmetic mismatch')
    return result


def presentations(result):
    return {name:[float(F(x,d)),float(F(y,d)),float(F(y-x,d))]
            for name,(x,y,d) in zip(('work','tip_z','mid_y','stress4'),result['bounds'],strict=True)}


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('file',nargs='?',type=Path,default=DATA)
    data = json.loads(parser.parse_args().file.read_text())
    checked = check_outputs(data)
    print(json.dumps({'choice':data['choice'],'denominator':data['denominator'],
                      'bounds':checked['bounds'],'approximate_low_high_width':presentations(checked)},
                     indent=2))
