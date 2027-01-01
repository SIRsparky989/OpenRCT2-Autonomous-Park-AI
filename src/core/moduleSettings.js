/*
 * Autonomous Park AI v0.22.0 – core/moduleSettings
 * Owns module settings responsibilities.
 * Explicit dependencies: lifecycle, mainWindow, parkState
 * Private variables and functions remain in this motor closure.
 */
function createModuleSettingsMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    var MODULE_KEYS;

    function autoBuild(){
        return engines.scenarioLearning.autonomous() && state.autonomous && state.building;
    }

    function autoReview(){
        return engines.scenarioLearning.autonomous() && state.autonomous && (state.selfReview || state.pathCleanup);
    }

    function autoLoans(){
        return state.financeMaster;
    }

    function pricingEnabled(){
        return state.ridePrices || state.shopPrices || state.entryPrices;
    }

    function loadModules(){
        try{
            var v = context.sharedStorage && context.sharedStorage.get('autonomousParkAI.modules.v1');
            if (v){
                MODULE_KEYS.forEach(function(k){
                    if (typeof v[k] === 'boolean')state[k] = v[k];
                });
                if(Number.isInteger(v.trackSource)&&v.trackSource>=0&&v.trackSource<=3)state.trackSource=v.trackSource;
                if(Number.isInteger(v.sceneryMode)&&v.sceneryMode>=0&&v.sceneryMode<=2)state.sceneryMode=v.sceneryMode;
                if (Number.isInteger(v.profile) && v.profile >= 0 && v.profile < 3)state.profile = v.profile;
            }
        }catch (e){
            console.log('[Park AI] Could not load module preferences: ' + String(e));
        }
    }

    function saveModules(){
        try{
            if (context.sharedStorage){
                var v = {profile:state.profile,trackSource:state.trackSource,sceneryMode:state.sceneryMode};
                MODULE_KEYS.forEach(function(k){
                    v[k] = state[k];
                });
                context.sharedStorage.set('autonomousParkAI.modules.v1', v);
            }
        }catch (e){
            console.log('[Park AI] Could not save module preferences: ' + String(e));
        }
    }

    function setModule(k, v){
        if (MODULE_KEYS.indexOf(k) < 0||state[k]===!!v)return;
        if (state.running)engines.lifecycle.stop('Modules changed; press Start automation.');
        state[k] = !!v;
        if(k==='parkHeatmap')engines.parkHeatmap.reset();
        if(k==='guestStatistics')engines.guestStatistics.reset();
        if(k==='pathNetworkAnalysis')engines.pathNetworkAnalysis.reset();
        if(k==='throughputAnalysis')engines.throughputAnalysis.reset();
        if(k==='useTelemetry'||k==='globalLearning'||k==='trackCreativity'||k==='rideStatRequirements')engines.designCache.freeDesignCache={};
        if(k==='liveTelemetry'||k==='observeTracks'||k==='globalLearning'){engines.liveRideObserver.reset();engines.trackObserver.reset();}
        if(k==='renovationLearning'||k==='observeTracks'||k==='globalLearning')engines.renovationLearning.clearPending();
        if (k === 'autonomous' && !state.autonomous)state.recoveryReport = [];
        state.lastPriceCheck = - 9999;
        state.lastMarketingCheck = - 9999;
        state.alternativeChecks = {};
        saveModules();
        engines.mainWindow.refresh();
    }

    function modulesText(){
        return 'Modules: ' + (state.autonomous ? 'AI ON':'AI OFF') + ' | Loans ' + (autoLoans() ? 'ON':'OFF') + ' | Tickets ' + (state.ridePrices ? 'ON':'OFF') + ' | Shops ' + (state.shopPrices ? 'ON':'OFF') + ' | Entry ' + (state.entryPrices ? 'ON':'OFF') + ' | ATM ' + (state.atm ? 'ON':'OFF') + ' | Land ' + (state.landExpansion && autoBuild() ? 'ON':'OFF') + ' | Ads ' + (state.marketing ? 'ON':'OFF') + ' | Scenario ' + (state.scenarioAware ? 'ON':'OFF');
    }

    // Independent automation modules. User preferences belong to the plugin, not a particular park.
    registerInitializer(71, function () {
        MODULE_KEYS = ['autonomous','building','staffing','research','parkControl','selfReview','autoDemolish','pathCleanup','terrainWork','landExpansion','scenarioAware','marketing','financeMaster','finance','borrowing','ridePrices','shopPrices','entryPrices','atm','globalLearning','observeTracks','guestAwareness','trackCreativity','legacyTracks','compactGrowth','liveTelemetry','useTelemetry','renovationLearning','adaptiveQueues','queueSizing','preventiveMaintenance','incidentRecoveryEnabled','autoRepair','rideStatRequirements','proximityAnalysis','parkHeatmap','throughputAnalysis','pathNetworkAnalysis','guestStatistics'];
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        autoBuild: autoBuild,
        autoLoans: autoLoans,
        autoReview: autoReview,
        loadModules: loadModules,
        get MODULE_KEYS() { return MODULE_KEYS; },
        modulesText: modulesText,
        pricingEnabled: pricingEnabled,
        saveModules: saveModules,
        setModule: setModule
    });
}
