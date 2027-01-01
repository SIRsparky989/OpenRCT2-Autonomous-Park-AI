/*
 * Autonomous Park AI v0.22.0 – core/bootstrap
 * Plugin registration and event subscriptions.
 * Explicit dependencies: actionGateway, adaptiveQueue, centralEngine, config, globalMemory, incidentRecovery, inventory, learningBackup, learningBackupWindow, lifecycle, loanRepayment, mainWindow, marketing, moduleSettings, parkState, parkStorage, playerTrackObserver, renovationLearning, staffing, terrainRecovery, trackObserver, updateCheck
 * Private variables and functions remain in this motor closure.
 */
function createBootstrapMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    function main() {
        engines.moduleSettings.loadModules();
        engines.scenarioLearning.read();
        engines.globalMemory.load();
        engines.learningBackup.onStartup();
        engines.renovationLearning.onStartup();
        engines.inventory.ensureCatalog(false);
        if (typeof ui !== 'undefined') ui.registerMenuItem('Autonomous Park AI', engines.mainWindow.openWindow);
        context.subscribe('interval.tick', engines.centralEngine.tick);
        // API hooks are optional on older builds; flag/vehicle polling remains available.
        try{context.subscribe('ride.breakdown', engines.incidentRecovery.recordBreakdown);}catch(e){}
        try{context.subscribe('vehicle.crash', engines.incidentRecovery.onCrash);}catch(e){}
        try{context.subscribe('ride.ratings.calculate',engines.renovationLearning.rating);}catch(e){}
        context.subscribe('action.query', function(e){
            engines.renovationLearning.before(e);
            if (!engines.inventory.catalogState && engines.lifecycle.supported())engines.inventory.ensureCatalog(true);
        });
        context.subscribe('action.execute', function(e){
            try{engines.scenarioLearning.observeAction(e);}catch(err){console.log("[Park AI] Scenario action observation: "+String(err));}
            if (e && e.action === 'cheatset' && e.result && engines.actionGateway.validResult(e.result))engines.inventory.invalidateInventory();
            if(state.pathNetworkAnalysis&&e&&e.result&&engines.actionGateway.validResult(e.result)&&/^(footpath|path)/.test(e.action))engines.pathNetworkAnalysis.reset();
            if(e&&e.result&&engines.actionGateway.validResult(e.result)&&/^(landbuyrights|landsetrights)$/.test(e.action)&&e.args){
                var a=e.args,x1=Math.floor(a.x1/32),y1=Math.floor(a.y1/32),x2=Math.floor(a.x2/32),y2=Math.floor(a.y2/32);
                if([x1,y1,x2,y2].every(Number.isFinite)&&x1<=x2&&y1<=y2&&(x2-x1+1)*(y2-y1+1)<=64)
                    for(var y=y1;y<=y2;y++)for(var x=x1;x<=x2;x++)if(engines.mapSurvey.inside(x,y))engines.acquisitionAvailability.purchaseObserved({x:x,y:y});
            }
            engines.loanRepayment.observeMoneyCheat(e);
            engines.staffing.observe(e);
            engines.marketing.observeMarketing(e);
            engines.playerTrackObserver.observe(e);
            engines.liveRideObserver.observe(e);
            engines.renovationLearning.after(e);
            engines.trainingAcademy.observe(e);
            engines.terrainRecovery.observe(e);
        });
        context.subscribe('map.change', function(){
            engines.globalMemory.flush();
            engines.lifecycle.resetPark();
            engines.playerTrackObserver.reset();
            engines.trackObserver.reset();
            engines.liveRideObserver.reset();
            engines.incidentRecovery.reset();
            engines.renovationLearning.reset();
            engines.adaptiveQueue.reset();
            engines.learningBackupWindow.close();
            engines.knowledgeWindow.close();
            engines.trainingWindow.close();
            engines.learningBackup.onStartup();
        });
        try{
            context.subscribe('map.changed', function(){
                if (engines.lifecycle.supported()){engines.learningBackup.onStartup();engines.updateCheck.checkUpdateOnce();}
            });
        }catch (e){
        }
        context.subscribe('map.save', function(){
            try{engines.scenarioLearning.sample(true);}catch(err){console.log("[Park AI] Scenario save observation: "+String(err));}
            engines.globalMemory.flush();
            engines.terrainRecovery.persist();
            if (!state.dry){
                if (engines.inventory.catalogState)engines.inventory.saveCatalog();
                engines.parkStorage.persistPark();
            }
        });
        if (engines.lifecycle.supported())engines.updateCheck.checkUpdateOnce();
    }

    registerInitializer(640, function () {
        registerPlugin({ name: 'Autonomous Park AI', version: engines.config.VERSION, authors: ['Sebastian Meijer'],
            type: 'local', licence: 'See README.md', minApiVersion: 34, targetApiVersion: 34, main: main });
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({

    });
}
