import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { VRM, VRMHumanBoneName } from '@pixiv/three-vrm';
import { HangRig } from '../components/avatar/petHang';
import { RigPoseBuffer } from '../components/avatar/rigPoseBuffer';

function figure(facing: number) {
  const scene = new THREE.Group(); if (facing < 0) scene.rotation.y = Math.PI;
  const root = new THREE.Group(); scene.add(root);
  const bones = new Map<VRMHumanBoneName, THREE.Object3D>();
  const add = (name: VRMHumanBoneName, parent: THREE.Object3D, x: number, y: number, z = 0) => {
    const n = new THREE.Object3D(); n.position.set(facing*x, y, facing*z); parent.add(n); bones.set(name, n); return n;
  };
  const hips = add('hips',root,0,.88), spine = add('spine',hips,0,.13), chest = add('chest',spine,0,.15), neck = add('neck',chest,0,.19);
  add('head',neck,0,.15);
  for (const [side,d] of [['left',1],['right',-1]] as const) {
    const arm=add(`${side}UpperArm`,chest,d*.14,.09), elbow=add(`${side}LowerArm`,arm,d*.20,-.10);
    add(`${side}Hand`,elbow,d*.22,-.04);
    const thigh=add(`${side}UpperLeg`,hips,d*.09,0), shin=add(`${side}LowerLeg`,thigh,0,-.40);
    const foot=add(`${side}Foot`,shin,0,-.39); add(`${side}Toes`,foot,0,-.04,.08);
  }
  const camera = new THREE.PerspectiveCamera(42,1,.01,30); camera.position.set(0,.85,3.2);camera.lookAt(0,.85,0);camera.updateMatrixWorld(true);
  const vrm={scene,humanoid:{getNormalizedBoneNode:(name:VRMHumanBoneName)=>bones.get(name)}} as unknown as VRM;
  return {bones,buffer:new RigPoseBuffer(root,hips),rig:new HangRig(vrm,camera,1.7,facing)};
}
describe('anatomical leg transitions',()=>{
 for (const facing of [-1,1]) for (const grip of ['hand','hip','feet'] as const) {
  it(`keeps lengths and limits abrupt joint changes (${grip}, ${facing})`,()=>{
    const {bones,buffer,rig}=figure(facing);
    const hang={grip,at:{x:.16,y:.82},anchor:{x:.1,y:.3}};
    const previous=new Map<string,THREE.Quaternion>();
    for(let f=0;f<250;f++){
      buffer.restoreMixerPose();buffer.captureMixerPose();
      rig.sync(f<90?{...hang}:null, f>=105?{kind:grip==='hand'?'feet':grip==='hip'?'back':'head',id:1,ragdoll:{down:2,side:.5}}:null,f/60);
      if(f>=90&&f<105){bones.get('rightUpperLeg')!.rotation.x=-.8*facing;bones.get('rightLowerLeg')!.rotation.x=1.2*facing;}
      rig.apply(1/60,f/60,{x:.18*Math.sin(f/12),y:0});
      for(const side of ['left','right'] as const){
        const thigh=bones.get(`${side}UpperLeg`)!,knee=bones.get(`${side}LowerLeg`)!,foot=bones.get(`${side}Foot`)!;
        const a=knee.getWorldPosition(new THREE.Vector3()).sub(thigh.getWorldPosition(new THREE.Vector3()));
        const b=foot.getWorldPosition(new THREE.Vector3()).sub(knee.getWorldPosition(new THREE.Vector3()));
        expect(a.length()).toBeCloseTo(.40,6);expect(b.length()).toBeCloseTo(.39,6);
        for(const joint of ['UpperLeg','LowerLeg'] as const){
          const name=side+joint,q=bones.get(name as VRMHumanBoneName)!.quaternion,prev=previous.get(name);
          if(f>=90&&prev)expect(q.angleTo(prev)).toBeLessThanOrEqual(8/60+1e-6);
          previous.set(name,q.clone());
        }
      }
    }
  });
 }
 for (const facing of [-1,1]) for(const x of [-.16,.16]) {
  it(`lets the unheld leg sag without dislocating the hip (${facing}, ${x})`,()=>{
    const {bones,buffer,rig}=figure(facing);
    for(let f=0;f<300;f++){
      buffer.restoreMixerPose();buffer.captureMixerPose();
      rig.sync({grip:'feet',at:{x,y:.82},anchor:{x,y:.2}},null,f/60);
      rig.apply(1/60,f/60,{x:0,y:0});
    }
    const angles=['left','right'].map(side=>{
      const thigh=bones.get(`${side}UpperLeg` as VRMHumanBoneName)!,knee=bones.get(`${side}LowerLeg` as VRMHumanBoneName)!,foot=bones.get(`${side}Foot` as VRMHumanBoneName)!;
      const a=knee.getWorldPosition(new THREE.Vector3()).sub(thigh.getWorldPosition(new THREE.Vector3()));
      const b=foot.getWorldPosition(new THREE.Vector3()).sub(knee.getWorldPosition(new THREE.Vector3()));
      const down=new THREE.Vector3(0,-1,0).applyQuaternion(thigh.parent!.getWorldQuaternion(new THREE.Quaternion()));
      expect(a.angleTo(b)).toBeLessThan(.85);
      return a.angleTo(down);
    });
    expect(Math.max(...angles)).toBeGreaterThan(1.0);
    expect(Math.max(...angles)).toBeLessThan(2.12);
    expect(Math.min(...angles)).toBeLessThan(.15);
  });
 }
});
