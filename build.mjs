import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {build} from 'esbuild'
const read = f=>readFileSync('src/'+f,'utf8')
mkdirSync('dist',{recursive:true})
const tabs=read('tabs.html')
const lab=read('main.js').replace('FIELD_BASE64',readFileSync('physics/field.bin').toString('base64')).replace('/*WGSL*/',()=>read('lab.wgsl'))
writeFileSync('dist/lab.html',read('page.html').replace('<header>',tabs+'<header>').replace('/*LAB*/',()=>lab))
const {outputFiles}=await build({entryPoints:['landscape/main.js'],loader:{'.bin':'binary'},bundle:true,format:'iife',minify:true,write:false,legalComments:'inline'})
const html=readFileSync('landscape/index.html','utf8').replace('<header>',tabs.replace('id="landscapeTab"','aria-current="true" id="landscapeTab"')+'<header>')
const license=readFileSync('node_modules/three/LICENSE','utf8')
writeFileSync('dist/landscape.html',html.replace('<script src="./bundle.js"></script>',()=>'<script>/*'+license+'*/\n'+outputFiles[0].text+'</script>'))

const stone=await build({entryPoints:['flight/stone.js'],loader:{'.glb':'binary'},bundle:true,format:'iife',minify:true,write:false,legalComments:'inline'})
writeFileSync('dist/stone.js',stone.outputFiles[0].contents)
const flight=await build({entryPoints:['flight/main.js'],loader:{'.bin':'binary','.jpg':'dataurl','.glb':'binary','.hdr':'binary'},bundle:true,format:'iife',minify:true,write:false,legalComments:'inline'})
const shell=readFileSync('flight/index.html','utf8')
writeFileSync('dist/index.html',shell.replace('<script src="./bundle.js"></script>',()=>'<script>/*'+license+'*/\n'+flight.outputFiles[0].text+'</script>'))
