import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
const read = f=>readFileSync('src/'+f,'utf8')
mkdirSync('dist',{recursive:true})
writeFileSync('dist/index.html',read('page.html').replace('/*LAB*/',()=>read('main.js').replace('FIELD_BASE64',readFileSync('physics/field.bin').toString('base64')).replace('/*WGSL*/',()=>read('lab.wgsl'))))
