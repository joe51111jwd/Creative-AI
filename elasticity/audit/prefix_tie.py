"""A two-dimensional reaction space where separate CG gains are indefinite.

This exact example needs only fractions and the isotropic compliance law on
one unit tetrahedron. No call to the face-tree or FEM code is necessary.
"""
from fractions import Fraction as F
import json


def require(ok):
    if not ok:
        raise AssertionError('invalid prefix identity')


def pair(p,q):
    """Complementary energy pairing using stress columns at e1,e2,e3."""
    x,t,a,b=p
    y,u,c,d=q
    h=t-a-b
    k=u-c-d
    return 3*(x*y+2*a*c+2*t*u+h*k)-F(3,5)*(x+h)*(y+k)


def loads(p):
    x,t,a,b=p
    return ((-x-a,t,b),(x,0,a),(0,0,-t),(a,-t,t-a-b))


def sequence(a,b):
    """Analytic tree start, first scalar CG step, and terminal optimum."""
    a,b=F(a),F(b)
    x,t=-a/2,(a+b)/4
    # Vanishing gradient of the squared norm of the supported reactions.
    require(2*x+a==4*t-a-b==0)
    start=(x,t,a,b)
    r=(F(3,5)*(x+t-a-b)-3*x,F(3,5)*(x+t-a-b)-6*t-3*(t-a-b),0,0)
    require(all(-r[i]==pair(start,k) for i,k in enumerate([(1,0,0,0),(0,1,0,0)])))
    alpha=(r[0]**2+r[1]**2)/pair(r,r)
    first=tuple(z+alpha*v for z,v in zip(start,r,strict=True))
    require(pair(first,r)==0)
    optimum=(-2*(a+b)/11,3*(a+b)/11,a,b)
    require(pair(optimum,(1,0,0,0))==pair(optimum,(0,1,0,0))==0)
    series=(start,first,optimum)
    require(all(pair(i,i)>pair(j,j) for i,j in zip(series,series[1:])))
    return series


def gram(p,q):
    return (pair(p,p),pair(p,q),pair(q,q))


def difference(a,b):
    return tuple(v-w for v,w in zip(a,b,strict=True))


def determinant(g):
    a,b,c=g
    return a*c-b*b


def main():
    A,B,C=sequence(1,0),sequence(0,1),sequence(1,2)
    G=[gram(p,q) for p,q in zip(A,B,strict=True)]
    require(G[-1]==(F(84,11),F(18,11),F(18,11)))
    for q in G:
        p=difference(q,G[-1])
        require(p[0]>=0 and p[2]>=0 and determinant(p)>=0)
    D=difference(G[0],G[1])
    require(D==(F(15,64),F(-33,256),F(39,640)))
    require(determinant(D)==-F(153,65536))
    mixed=[u+4*v+4*w for u,v,w in G]
    fresh=[pair(q,q) for q in C]
    require(mixed[1]-mixed[0]==F(3,80))
    require(mixed[0]==fresh[0] and mixed[2]==fresh[2])
    print(json.dumps({'pair_grams':G,'first_difference':D,'determinant':determinant(D),
                      'combined_after_iteration':mixed,'combined_before_iteration':fresh},
                     default=str,indent=2))


if __name__=='__main__':
    main()
