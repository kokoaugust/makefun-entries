import{readdirSync as r,readFileSync as f,writeFileSync as w}from'fs'
let e=process.env,i=e.MAKEFUN_INPUT_DIR||'/input',o=e.MAKEFUN_OUTPUT_DIR||'/output',n=r(i)[0]
w(o+'/'+n.slice(0,-2)+'out',f(i+'/'+n,'utf8').split('\n').map(l=>[...l].map((c,j,a)=>a[j^1]??c).join('')).join('\n'))
