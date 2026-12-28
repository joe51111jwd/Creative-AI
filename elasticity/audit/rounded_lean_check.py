"""Compare the standalone integers with the literal input data of the Lean model.

Run at the project root with python -S -m audit.rounded_lean_check.  This reads
the Lean sources.  It does not invoke the elaborator or the Lean kernel.
"""
from __future__ import annotations

from ast import literal_eval
from hashlib import sha256
from itertools import permutations, product
from pathlib import Path
import json
import re

from .rounded_outputs import DATA, FORCES, check_outputs
from .rounded_verify import DATA as PRIMARY, CELLS, N, SHAPE, require, verify

LEAN = Path(__file__).resolve().parents[1] / 'LocalEdit'


def source(name):
    return (LEAN / f'{name}.lean').read_text()


def one(text, pattern):
    matches = re.findall(pattern,text,re.MULTILINE)
    require(len(matches)==1,f'unexpected number of matches for {pattern}')
    return matches[0]


def nodal(text, name):
    line = one(text,rf'^noncomputable def {name} : [^\n]+? := (.+)$')
    body = one(line,r'nodal% "([0-9 -]+)"')
    return [int(a) for a in body.split(' ')]


def integer(text, name):
    return int(one(text,rf'^def {name} : ℤ := (-?\d+)$'))


def beam_check(primary, search):
    beam = source('Beam')
    board = source('Board')
    cube = source('CubeData')
    for i,p in enumerate(search['survivors']):
        label = ('winner₁','winner₂')[i]
        require(literal_eval(one(beam,rf'^def {label} : Choice := (.+)$'))==p,'choice')
    require('def board := Part.geometry winner₁' in board,'board')
    for text in (board,beam):
        require(tuple(map(int,re.findall(r'cube (\d+) d\.',text)))==CELLS,'variable cubes')
        common = one(text,r'^def common : \w+ :=([\s\S]*?)\n\n')
        fixed = [int(n) for g in re.findall(r'(?:four|block) ([0-9 ]+)',common)
                 for n in g.split()]
        fixed.extend(map(int,re.findall(r'cube (\d+) 6',common)))
        require(sorted(fixed+list(CELLS))==list(range(30)),'fixed cubes')
    for label,rhs in zip(('load','tip','middle'),FORCES,strict=True):
        text = beam if label=='load' else board
        require(literal_eval(one(text,rf'^def {label} : Sparse := (.+)$'))==list(rhs.items()),
                'load label or value')
    for name,step in (('low',0),('high',1)):
        matrix = one(cube,rf'^def {name} : Matrix .+? := !!\[([^\]]+)\]')
        values = [int(x) for x in re.findall(r'\d+',matrix)]
        paths = []
        for order in permutations(range(3)):
            for axis in range(3):
                word = order[:order.index(axis)+step]
                paths.append(sum(4>>k for k in word))
        require(values==paths,'edge path')
    short = source('ShortData')
    require(primary['trial_denominator']==2**20 and 'def denom : Int := 2^20' in beam,
            'dyadic scale')
    for j,trial in enumerate(primary['trials']):
        require(nodal(short,'x'+str(j))==trial,'changed trial')


def cube_data(text,j,record):
    """Invert all 5,400 slots, including checked zero padding."""
    flat = nodal(text,'yy'+str(j))
    require(len(flat)==30*N,'wrong padded size')
    require(f'fun c i => yy{j} (c*180+i)⟩' in text,'unexpected indexing')
    require(nodal(text,'w'+str(j))==record['primal'],'primal mismatch')
    count = 0
    for c,(x,y,z) in enumerate(product(*(range(n) for n in SHAPE))):
        row = [0]*24
        for i,v in enumerate(flat[N*c:N*(c+1)]):
            a,t = divmod(i,3)
            b,Z = divmod(a,3)
            X,Y = divmod(b,4)
            dx,dy,dz = X+1-x,Y-y,Z-z
            if all(d in (0,1) for d in (dx,dy,dz)):
                row[3*(4*dx+2*dy+dz)+t] = v
                count += 1
            else:
                require(v==0,'nonzero padded entry')
        require(row==record['cubes'][c],'local field mismatch')
    return count


def compare():
    primary = json.loads(PRIMARY.read_text())
    data = json.loads(DATA.read_text())
    search = verify(primary)
    cert = check_outputs(data)
    beam_check(primary,search)
    require(primary['choice']==data['choice'],'choice changed')
    D = data['denominator']
    ref = data['fields'][0]
    for a,b in zip(ref['primal'],primary['primal'],strict=True):
        require(a*primary['trial_denominator']==b*D,'incumbent primal changed')
    for ra,rb in zip(ref['cubes'],primary['cubes'],strict=True):
        for a,b in zip(ra,rb,strict=True):
            require(a*primary['dual_denominator']==b*D,'incumbent dual changed')
    text = source('RoundedData')
    entries = sum(cube_data(text,j,row) for j,row in enumerate(data['fields']))
    values = dict(D=D,M=cert['moment_numerator'],ml=cert['midpoint_roots'][0],
                  mh=cert['midpoint_roots'][1],ms=cert['stress_radius'],
                  tipRadius=cert['point_radii'][0],midRadius=cert['point_radii'][1])
    for i,j in ((0,0),(0,1),(0,2),(1,1),(2,2)):
        for k,t in (('L','linear_numerators'),('U','effort_numerators')):
            values[f'{k}{i}{j}']=cert[t][i][j]
    for key,v in values.items():
        require(integer(text,key)==v,'scalar mismatch '+key)
    for j,limit in enumerate(cert['bounds']):
        line = one(text,rf'^def limit{j} : ℤ × ℤ × ℤ := (.+)$')
        require(literal_eval(line)==tuple(limit),'endpoint mismatch')
    lean = source('Rounded')
    statement = one(lean,r'^theorem all_four ([\s\S]*?) := by')
    decimals = [(int(a),int(b)) for a,b in re.findall(r'(-?\d+)/(\d+)',statement)]
    expected = []
    for lo,hi,den in cert['bounds']:
        scale = 10**11
        expected.extend(((lo*scale//den,scale),(-((-hi*scale)//den),scale)))
    require(decimals==expected,'theorem endpoints differ from outward rounding')
    return dict(rounded_data_sha256=sha256(text.encode()).hexdigest(),
                primary_sha256=sha256(PRIMARY.read_bytes()).hexdigest(),
                three_load_sha256=sha256(DATA.read_bytes()).hexdigest(),
                shared_trial_entries=2*N,source_load_entries=sum(map(len,FORCES)),
                edge_path_indices=36,primal_entries=3*N,local_free_entries=entries,
                local_clamped_zeros=3*30*24-entries,nonlocal_zero_padding=3*30*N-entries,
                scalar_integers=len(values),limit_integers=3*len(cert['bounds']),
                outward_decimal_endpoints=len(decimals))


if __name__=='__main__':
    print(json.dumps(compare(),indent=2))
