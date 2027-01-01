/*
 * Autonomous Park AI v0.22.0 – ui/moduleWindow
 * Owns module window responsibilities.
 * Explicit dependencies: mainWindow, moduleSettings, panelFramework, parkState
 * Private variables and functions remain in this motor closure.
 */
function createModuleWindowMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    function refreshModules(){
        var w = state.modulesWindow;
        if (!w)return;
        engines.moduleSettings.MODULE_KEYS.forEach(function(k){
            var a = w.findWidget('m_' + k);
            if (a)a.isChecked = state[k];
        });
        var t = w.findWidget('moduleHint');
        if (t)t.text = state.running ? 'RUNNING - change settings to pause':'Select modules, then Start automation';
    }

    function openModules(){
        if (state.modulesWindow){
            engines.panelFramework.showExisting(state.modulesWindow);
            return;
        }
        var fit=engines.panelFramework.fitPanel(292);
        function rows(a){
            return a.map(function(f){return [engines.mainWindow.checkbox('m_'+f[0],f[1],0,state[f[0]],function(v){engines.moduleSettings.setModule(f[0],v);})];});
        }
        var groups=[
            {title:'Park AI',rows:rows([['autonomous','Autonomous park AI (master)'],['building','Build attractions, shops & paths'],['staffing','Hire staff'],['research','Research funding / priorities'],['parkControl','Park opening / closing'],['scenarioAware','Scenario objective priorities']])},
            {title:'Construction',rows:rows([['legacyTracks','Allow tracked rides'],['compactGrowth','Prefer compact park growth'],['terrainWork','Terrain preparation'],['landExpansion','Buy land / construction rights'],['pathCleanup','Clean up orphan AI paths'],['queueSizing','Demand-based new queue size'],['adaptiveQueues','Resize existing queues']])},
            {title:'Ride care',rows:rows([['selfReview','Test and review AI rides'],['autoDemolish','Remove rejected AI rides'],['autoRepair','Automatic track improvements'],['incidentRecoveryEnabled','Recover incident rides'],['preventiveMaintenance','Preventive inspections / mechanics']])},
            {title:'Money & marketing',rows:rows([['marketing','Automatic marketing campaigns'],['financeMaster','Loan management (master)'],['finance','Automatic loan repayment'],['borrowing','Borrow for AI/ATM projects'],['ridePrices','Dynamic ride ticket prices'],['shopPrices','Dynamic shop / photo / toilet prices'],['entryPrices','Dynamic park entrance fee'],['atm','Automatic ATM construction']])},
            {title:'Learning & awareness',rows:rows([['globalLearning','Global track learning (master)'],['observeTracks','Observe existing / player tracks'],['liveTelemetry','Measure live coaster runs'],['useTelemetry','Use measured data in designs'],['renovationLearning','Learn from player renovations'],['guestAwareness','Guest food / drink / toilet needs'],['trackCreativity','Creative course preferences']]).concat([[engines.mainWindow.button('knowledgeDetails','Learning & telemetry details',8,0,304,engines.knowledgeWindow.open)],[engines.mainWindow.button('knowledgeBackup','AI knowledge backup / transfer',8,0,304,engines.learningBackupWindow.open)]])},
            {title:'Park intelligence',rows:rows([['rideStatRequirements','Type-specific rating requirements'],['proximityAnalysis','Track surroundings analysis'],['parkHeatmap','Guest & litter heatmap'],['throughputAnalysis','Ride & stall throughput'],['pathNetworkAnalysis','Path network analysis'],['guestStatistics','Guest statistics']]).concat([[engines.mainWindow.button('intelligenceDetails','Park intelligence details',8,0,304,engines.knowledgeWindow.openIntelligence)]])}
        ];
        var pages=engines.panelFramework.groupedPages(groups,40,fit.height-37);
        engines.panelFramework.openPaged('modulesWindow', engines.mainWindow.WINDOW + '-modules', 'Automation modules', fit, [engines.mainWindow.label('moduleHint', 20)], pages);
        refreshModules();
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        openModules: openModules,
        refreshModules: refreshModules
    });
}
