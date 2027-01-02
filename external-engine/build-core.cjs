'use strict';
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),{build,manifest}=require('../scripts/build.cjs');
const source=build(false,true);
const marker='    globalThis.__testEngines = Object.freeze(testEngines);';
if(!source.includes(marker))throw Error('Missing composition boundary');
const facade=`    // Narrow external host lifecycle/control port; not a native game API.
    globalThis.parkExternalControl = Object.freeze({
      motorCount: ${manifest.modules.length},
      configure: function(profile,mode) {
        var s=testEngines.parkState.state;
        if(s.running)throw Error('Stop before changing settings');
        s.profile=profile;
        // Preview: all original decision engines, no writes. Management: the
        // existing player-training lane with only allowlisted native actions.
        testEngines.scenarioLearning.setMode(mode===1?1:0);
        testEngines.scenarioLearning.setPolicy(0);
        s.dry=mode!==1;
        s.globalLearning=false;
        s.observeTracks=false;
        s.renovationLearning=false;
        s.liveTelemetry=false;
        s.adaptiveQueues=false;
        s.selfReview=false;
        s.autoDemolish=false;
        s.pathCleanup=false;
        s.incidentRecoveryEnabled=false;
        s.autoRepair=false;
        s.preventiveMaintenance=false;
        // Keep guest statistics off until the complete entity mirror is verified.
        s.guestStatistics=false;
        s.guestAwareness=false;
        if(mode===1)s.building=false;
        else s.building=true;
      },
      start: function(){return testEngines.lifecycle.start('External engine started',true);},
      stop: function(){if(testEngines.parkState.state.running)testEngines.lifecycle.stop('External session stopped');},
      status: function(){
        var s=testEngines.parkState.state;
        return {running:!!s.running,busy:!!s.busy,dry:!!s.dry,cycles:s.cycles,actions:s.actions,
          decision:String(s.decision||'').slice(0,200),build:String(s.buildNote||'').slice(0,200),
          latest:s.history.length ? String(s.history[s.history.length-1].choice||'').slice(0,150):''};
      }
    });`;
const out=source.replace(marker,facade);
if(out.includes('globalThis.__testEngines'))throw Error('Unexpected public test export');
fs.writeFileSync(path.join(__dirname,'android/assets/engine.js'),out);
console.log('External asset: '+manifest.modules.length+' unchanged motor sources, '+Buffer.byteLength(out)+' bytes');
