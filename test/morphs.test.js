import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {BoxGeometry} from 'three'
import {builder} from '../examples/case.js'
import {loadModel} from '../src/model.js'
import {plan} from '../src/plan.js'
import {bake,render} from '../src/bake.js'
import {library,verify} from '../src/library.js'

function shapeFixture(){
 const {json:g,attribute,finish}=builder()
 const box=new BoxGeometry(.5,.5,.5)
 const position=box.attributes.position.array
 const target=(axis)=>({POSITION:attribute(position.map((x,i)=>i%3===axis?x:0),'VEC3',{min:[0,1,2].map(i=>i===axis?-.25:0),max:[0,1,2].map(i=>i===axis?.25:0)})})
 const primitive={attributes:{POSITION:attribute(position,'VEC3',{min:[-.25,-.25,-.25],max:[.25,.25,.25]}),NORMAL:attribute(box.attributes.normal.array,'VEC3')},indices:attribute(box.index.array,'SCALAR'),targets:[target(0),target(1)]}
 g.meshes=[{primitives:[primitive],weights:[0,0],extras:{targetNames:['Width','Height']}}]
 g.nodes=[{mesh:0,name:'Test'}]
 g.scenes[0].nodes=[0]
 g.animations=[{name:'Both',samplers:[{input:attribute(new Float32Array([0,1]),'SCALAR',{min:[0],max:[1]}),output:attribute(new Float32Array([0,0,1,1]),'SCALAR')}],channels:[{sampler:0,target:{node:0,path:'weights'}}]}]
 return finish()
}
const width={mesh:'Test',target:'Width',weight:.5}
const base={samples:1,pivot:[48,48],elevation:0,pixelsPerMeter:40}
test('named shape controls survive animation sampling and leave unselected channels alone',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'morph-takes-'))
 t.after(()=>rm(dir,{recursive:true,force:true}))
 const file=join(dir,'case.glb')
 await writeFile(file,shapeFixture())
 const model=await loadModel(file)
 assert.deepEqual(model.info.morphs,[{mesh:'Test',targets:['Width','Height']}])
 const span=t=>[t.bounds[2]-t.bounds[0],t.bounds[3]-t.bounds[1]]
 const neutral=render(model,plan(base))
 const changed=render(model,plan({...base,morphs:[width]}))
 assert.deepEqual(span(neutral.tiles[0]),[20,20])
 assert.deepEqual(span(changed.tiles[0]),[30,20])
 assert.deepEqual(span(render(model,plan(base)).tiles[0]),[20,20])
 const pack=await bake(file,join(dir,'take'),{...base,clip:0,frames:2,morphs:[width]})
 assert.deepEqual(pack.boundsXYXYExclusive[0],[33,38,63,58])
 assert.deepEqual(pack.boundsXYXYExclusive[8],[33,28,63,68])
 const recipe=join(dir,'recipe.json')
 await writeFile(recipe,JSON.stringify({assets:[{id:'prop',source:'case.glb',plan:base,motions:[
 {id:'still',take:'a'},{id:'still',take:'b',morphs:[width]}
 ]}]}))
 const lib=join(dir,'lib')
 assert.equal((await library(recipe,lib)).baked,2)
 assert.equal((await verify(lib)).verified,2)
 for(const morphs of [[{...width,target:'Missing'}],[{...width,mesh:'Missing'}]])
   assert.throws(()=>render(model,plan({...base,morphs})),/morph/i)
 model.meshes.push(model.meshes[0])
 assert.throws(()=>render(model,plan({...base,morphs:[width]})),/morph/i)
})
test('invalid morph overrides fail explicitly',()=>{
 for(const morphs of [null,{},[null],[width,width],[{...width,weight:2}],[{...width,weight:NaN}],[{...width,other:1}],[{...width,target:''}]])
 assert.throws(()=>plan({morphs}),/morph/i)
})
