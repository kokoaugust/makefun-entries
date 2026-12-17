code = """import{readFileSync,writeFileSync,readdirSync}from'fs';
let id=process.argv[2]||readdirSync('/input').find(f=>f.endsWith('.in')).slice(0,-3);
let L=readFileSync(`/input/${id}.in`,'utf8').split('\\n');
if(L.at(-1)==='')L.pop();
let s=new Set(),o=L.length?[L[0]]:[];
for(let i=1;i<L.length;i++){let l=L[i];if(!s.has(l)){s.add(l);o.push(l)}}
writeFileSync(`/output/${id}.out`,o.length?o.join('\\n')+'\\n':'');
"""
with open("entry.txt", "w") as f:
    f.write(code)
print(len(code))
