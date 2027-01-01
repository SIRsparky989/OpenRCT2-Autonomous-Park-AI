/*
 * Native backup transport: portable .park snapshot and local shared-store slots.
 * No filesystem, external service, network or ride modifications. Manual
 * operations require a stopped, non-dry single-player park.
 */
function createLearningBackupMotor(engines, registerInitializer) {
    "use strict";
    var state, startupChecked=false, startupNotice='';
    var ROOT='autonomousParkAI.globalLearning.backup.v1.';
    var PARK_KEY=ROOT+'portable';
    registerInitializer(7.5,function(){state=engines.parkState.state;});

    function requirePark(){
        if(!engines.lifecycle.supported())throw new Error('Load a single-player park first.');
        if(state.running||state.busy||engines.workScheduler.planningContinuation||engines.workScheduler.buildContinuation)
            throw new Error('Stop automation and wait for pending work.');
        if(state.dry)throw new Error('Disable Analyse only before transferring knowledge.');
    }
    function shared(){
        if(!context.sharedStorage||typeof context.sharedStorage.set!=='function')throw new Error('Shared storage unavailable.');
        return context.sharedStorage;
    }
    function envelope(data){
        return {format:'autonomousParkAI.learning-backup',schema:1,pluginVersion:engines.config.VERSION,createdAt:Date.now(),data:engines.memoryTransfer.normalize(data)};
    }
    function read(store,key){
        var b=store.get(key);
        if(b===undefined||b===null)return null;
        if(!b||b.format!=='autonomousParkAI.learning-backup'||b.schema!==1)throw new Error('Unsupported backup format; not changed.');
        return engines.memoryTransfer.normalize(b.data);
    }
    function write(store,key,data){
        // Native Configuration retains object references. Always keep an independent copy.
        store.set(key,envelope(data));
    }
    function info(data){
        return Object.keys(data.layouts).length+' layouts / '+data.observations+' results'+(data.telemetry?' / '+Object.keys(data.telemetry.records).length+' live runs':'');
    }
    function portableExport(){
        requirePark();
        var storage=context.getParkStorage(), data=engines.globalMemory.snapshot();
        if(!data.observations&&!(data.telemetry&&Object.keys(data.telemetry.records).length))throw new Error('No learned results to export yet.');
        var prior=read(storage,PARK_KEY);
        if(prior)data=engines.memoryTransfer.merge(prior,data);
        write(storage,PARK_KEY,data);
        return 'Export ready: '+info(data)+'. Save this park now.';
    }
    function importData(data){
        if(!data)throw new Error('No backup found in this slot.');
        var current=engines.globalMemory.snapshot(),merged=engines.memoryTransfer.merge(current,data);
        var before=engines.memoryTransfer.normalize(current);
        if(JSON.stringify(merged)===JSON.stringify(before))return 'Already imported: '+info(merged)+'.';
        // Never replace live knowledge without a successful pre-import backup.
        write(shared(),ROOT+'preImport',current);
        engines.globalMemory.commitSnapshot(merged);
        return 'Merged '+(merged.observations-current.observations)+' new results. Total '+info(merged)+'.';
    }
    function portableImport(){requirePark();return importData(read(context.getParkStorage(),PARK_KEY));}
    function localBackup(){
        requirePark();
        var data=engines.globalMemory.snapshot();
        if(!data.observations&&!(data.telemetry&&Object.keys(data.telemetry.records).length))throw new Error('No learned results to back up yet.');
        var store=shared(),prior=read(store,ROOT+'manual');
        if(prior)data=engines.memoryTransfer.merge(prior,data);
        write(store,ROOT+'manual',data);
        return 'Local backup saved: '+info(data)+'.';
    }
    function restoreLocal(which){
        requirePark();
        if(['manual','preImport','upgrade'].indexOf(which)<0)throw new Error('Unknown backup slot.');
        return importData(read(shared(),ROOT+which));
    }
    function onStartup(){
        // Once per plugin session; read-only on a truly fresh installation.
        if(startupChecked||!engines.lifecycle.supported()||state.dry)return;
        startupChecked=true;
        try{
            var data=engines.globalMemory.snapshot();
            if(!data.observations&&!(data.telemetry&&Object.keys(data.telemetry.records).length))return;
            var store=shared(),previous=store.get(ROOT+'lastVersion');
            if(previous===engines.config.VERSION)return;
            var prior=read(store,ROOT+'upgrade');
            write(store,ROOT+'upgrade',prior?engines.memoryTransfer.merge(prior,data):data);
            store.set(ROOT+'lastVersion',engines.config.VERSION);
            startupNotice='Upgrade backup protected '+info(data)+'.';
            console.log('[Park AI] '+startupNotice);
        }catch(e){startupNotice='Upgrade backup unavailable: '+String(e);console.log('[Park AI] '+startupNotice);}
    }
    function describe(){
        var lines=[];
        function describeSlot(label,store,key){
            try{var d=read(store,key);lines.push(label+': '+(d?info(d):'none'));}
            catch(e){lines.push(label+': unreadable');}
        }
        try{lines.push('Global: '+info(engines.globalMemory.snapshot()));}catch(e){lines.push('Global memory protected');}
        if(engines.lifecycle.supported())describeSlot('Park export',context.getParkStorage(),PARK_KEY);
        try{
            var store=shared();describeSlot('Local backup',store,ROOT+'manual');
            describeSlot('Before import',store,ROOT+'preImport');describeSlot('Upgrade backup',store,ROOT+'upgrade');
        }catch(e){lines.push('Local storage unavailable');}
        if(startupNotice)lines.push(startupNotice);
        return lines;
    }
    return Object.freeze({portableExport:portableExport,portableImport:portableImport,localBackup:localBackup,restoreLocal:restoreLocal,onStartup:onStartup,describe:describe});
}
