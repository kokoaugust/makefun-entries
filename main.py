import os,glob
E=os.getenv;D=E('MAKEFUN_INPUT_DIR','/input');i,=glob.glob(D+'/*')
t=open(i,'rb').read().split();a='';p=1
while p<len(t):
 R,C=map(int,t[p:p+2]);p+=2;W=C+2;h=b'#'*(W+1)
 g=h+b'##'.join(t[p:p+R])+h;p+=R
 s=g.index(83);e=g.index(69);d=[-1]*len(g);d[s]=0;q=[s]
 for x in q:
  for y in x-1,x+1,x-W,x+W:
   if d[y]<0<g[y]-35:d[y]=d[x]+1;q+=y,
 a+=f'{d[e]}\n'
open(E('MAKEFUN_OUTPUT_DIR','/output')+i[len(D):-3]+'.out','w').write(a)
