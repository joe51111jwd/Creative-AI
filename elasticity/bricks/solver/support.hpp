#pragma once
#include "mesh.hpp"

namespace brick {
// Restrict each trilinear coarse basis function to separate connected
// components of its support. Thin bars can pass close together without
// sharing even a single free node. Such bars should move independently.
struct Support {
    vector<Corners> elem,node;
    vector<int> offset;

    Support(const Mesh& mesh,int h,bool split) {
        int nx=(mesh.shape[0]+h-1)/h+1;
        int ny=(mesh.shape[1]+h-1)/h+1;
        int nz=(mesh.shape[2]+h-1)/h+1;
        int yz=ny*nz;
        const auto base = [&](const Point& p) {
            return ((p[0]/h)*ny+p[1]/h)*nz+p[2]/h;
        };
        Corners off{};
        for (int u=0; u<8; ++u) off[u]=bit(u,0)*yz+bit(u,1)*nz+bit(u,2);
        int m=int(mesh.cells.size());
        elem.resize(m);
        Corners empty;
        empty.fill(-1);
        node.assign(mesh.n,empty);
        vector<int> representative(8*m,-1);
        vector<int> count(nx*yz);
        if (split) {
            struct Link { int local,slot,coarse; };
            vector<vector<Link>> links(h*h*h);
            for (int r=0; r<h*h*h; ++r) {
                for (int v=0; v<8; ++v) {
                    Point t{r/(h*h)+bit(v,0),(r/h)%h+bit(v,1),r%h+bit(v,2)};
                    int zeros=0,ones=0;
                    for (int j=0; j<3; ++j) {
                        if (t[j]==0) zeros|=4>>j;
                        if (t[j]==h) ones|=4>>j;
                    }
                    for (int u=0; u<8; ++u) if (!(u&zeros) && !(~u&ones))
                        links[r].push_back({v,u^ones,u});
                }
            }
            // Each occurrence (fine cell, coarse corner) has an index 8e+u.
            // Union two occurrences only through a free fine node at which
            // both interpolants use the same coarse slot with positive weight.
            auto root = [&](int j) {
                while (representative[j]!=j) {
                    representative[j]=representative[representative[j]];
                    j=representative[j];
                }
                return j;
            };
            for (int e=0; e<m; ++e) {
                auto& p=mesh.origins[e];
                int key=(p[0]%h*h+p[1]%h)*h+p[2]%h;
                for (auto [local,slot,u] : links[key]) {
                    int i=mesh.cells[e][local];
                    if (i==mesh.n) continue;
                    int& v=node[i][slot];
                    int j=8*e+u;
                    int& w=representative[j];
                    if (w<0) w=v<0 ? j : v;
                    if (v<0) v=w;
                    if (w!=v) {
                        v=root(v);
                        w=root(w);
                        if (v!=w) {
                            int lo=std::min(v,w),hi=std::max(v,w);
                            representative[hi]=lo;
                            v=w=lo;
                        }
                    }
                }
            }
            for (int j=0; j<8*m; ++j) if (representative[j]>=0) {
                representative[j]=root(j);
                if (representative[j]==j)
                    ++count[base(mesh.origins[j/8])+off[j%8]];
            }
        } else {
            for (auto& p : mesh.origins) for (int a : off) count[base(p)+a]=1;
        }
        int size=0;
        offset.resize(nx+2);
        for (int x=0; x<nx; ++x) {
            offset[x]=size;
            for (int i=x*yz; i<(x+1)*yz; ++i) {
                int n=count[i];
                count[i]=size;
                size+=3*n;
            }
        }
        offset[nx]=offset[nx+1]=size;
        for (int e=0; e<m; ++e) {
            int b=base(mesh.origins[e]);
            for (int u=0; u<8; ++u) {
                int j=representative[8*e+u];
                int& id=count[b+off[u]];
                if (!split) elem[e][u]=id;
                else if (j<0) elem[e][u]=-1;
                else if (j==8*e+u) {
                    elem[e][u]=id;
                    id+=3;
                } else elem[e][u]=elem[j/8][j%8];
            }
        }
        for (int i=0; i<mesh.n; ++i) {
            int b=base(mesh.nodes[i]);
            for (int u=0; u<8; ++u) {
                int& j=node[i][u];
                if (split) {
                    if (j>=0) j=elem[j/8][j%8];
                } else if (b+off[u]<int(count.size())) j=count[b+off[u]];
            }
        }
    }
};
} // namespace brick
