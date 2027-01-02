'use strict';
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),{build,manifest}=require('../scripts/build.cjs');
let source=build(false,true);
// The legacy ACE client lives INSIDE the APK in this architecture. Its old
// "local fallback" text described the previous in-game architecture, not this one.
const obsoleteStatus=/return external\.status\(\)\+' \| ACE v2: '[\s\S]*?\+'ms';/;
if(!obsoleteStatus.test(source))throw Error('Missing ACE status compatibility hook');
source=source.replace(obsoleteStatus,"return 'External APK | 167 motors | no in-game AI fallback';");
const marker='    globalThis.__testEngines = Object.freeze(testEngines);';
if(!source.includes(marker))throw Error('Missing composition boundary');
const facade=`    // Narrow external host lifecycle/control port; not a native game API.
    globalThis.parkExternalControl = Object.freeze({
      motorCount: ${manifest.modules.length},
      configure: function(profile,mode,operation,policy) {
        var s=testEngines.parkState.state;
        if(s.running)throw Error('Stop before changing settings');
        s.profile=profile;
        testEngines.scenarioLearning.setMode(operation===undefined?0:operation);
        testEngines.scenarioLearning.setPolicy(policy===undefined?0:policy);
        s.globalLearning=mode===1 && testEngines.scenarioLearning.operation()!==2;
        this.enforce(mode);
      },
      enforce: function(mode,previousOperation){
        var s=testEngines.parkState.state;
        s.dry=mode!==1;
        
        s.observeTracks=false;s.renovationLearning=false;s.liveTelemetry=false;
        s.adaptiveQueues=false;s.selfReview=false;s.autoDemolish=false;s.pathCleanup=false;
        s.incidentRecoveryEnabled=false;s.autoRepair=false;s.preventiveMaintenance=false;
        s.guestStatistics=false;s.guestAwareness=false;s.atm=false;s.terrainWork=false;s.landExpansion=false;
        s.building=false;
        if(mode===0||testEngines.scenarioLearning.operation()===2)s.globalLearning=false;
        else if(previousOperation===2)s.globalLearning=true;
      },
      importKnowledge:function(data){
        var s=testEngines.parkState.state;
        if(s.running||s.busy||s.dry||testEngines.trainingAcademy.active())throw Error('Stop AI and finish teaching before import');
        var current=testEngines.globalMemory.snapshot();
        var merged=testEngines.memoryTransfer.merge(current,data);
        testEngines.globalMemory.commitSnapshot(merged);
        return 'Legacy knowledge merged: '+Object.keys(merged.layouts).length+' layouts / '+merged.observations+' results';
      },
      refresh:function(){testEngines.mainWindow.refresh();},
      start: function(){return testEngines.lifecycle.start('External engine started',true);},
      stop: function(){if(testEngines.parkState.state.running)testEngines.lifecycle.stop('External session stopped');},
      status: function(){
        var s=testEngines.parkState.state;
        return {running:!!s.running,busy:!!s.busy,dry:!!s.dry,operation:testEngines.scenarioLearning.operation(),policy:testEngines.scenarioLearning.learningPolicy(),profile:s.profile,cycles:s.cycles,actions:s.actions,
          decision:String(s.decision||'').slice(0,200),build:String(s.buildNote||'').slice(0,200),
          latest:s.history.length ? String(s.history[s.history.length-1].choice||'').slice(0,150):''};
      }
    });`;
const out=source.replace(marker,facade);
if(out.includes('globalThis.__testEngines'))throw Error('Unexpected public test export');
fs.writeFileSync(path.join(__dirname,'android/assets/engine.js'),out);
console.log('External asset: '+manifest.modules.length+' unchanged motor sources, '+Buffer.byteLength(out)+' bytes');
