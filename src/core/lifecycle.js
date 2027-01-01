/*
 * Autonomous Park AI v0.22.0 – core/lifecycle
 * Stop, reset, invalidation and completion for the active park.
 * Explicit dependencies: coordinates, corridorState, designCache, failedFamilies, guestDemand, inventory, layoutOriginality, libraryJobs, mainWindow, maintenancePlanner, mapSurvey, parkState, parkStorage, pricing, roundMonitor, spaceAtlas, trackLibrary, updateCheck, workScheduler, zoneSurvey
 * Private variables and functions remain in this motor closure.
 */
function createLifecycleMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    var lastIdleSave;

    function supported() {
        return context.mode === 'normal' && network.mode === 'none';
    }

    function start(reason, immediate) {
        if (state.running)return true;
        engines.progressWatchdog.pump();
        if (!supported() || state.busy){
            engines.roundMonitor.log(state.busy?'AI is waiting for an active native operation; see watchdog status.':'Open a single-player park first.');
            return false;
        }
        if (engines.trainingAcademy.active())return false;
        if (engines.scenario.scenarioObjective().status==='failed'){
            engines.roundMonitor.log('Scenario failed: automation stays stopped.');
            return false;
        }
        engines.parkStorage.restorePark();
        if (state.incomplete !== null){
            var prior = map.rides.filter(function(r){return r.id === state.incomplete;})[0];
            if (prior){
                engines.roundMonitor.log(prior.status === 'open' ? 'Recovery: open ride #' + prior.id + ' retained.':'Recovery: closed ride #' + prior.id + ' left for inspection.');
                if (prior.status !== 'open')state.cooldown[prior.type] = state.cycles + 8;
            }
            state.incomplete = null;
        }
        engines.inventory.invalidateInventory();
        state.epoch++;
        state.running = true;
        try{engines.scenarioLearning.start();}catch(e){console.log("[Park AI] Scenario observation unavailable: "+String(e));}
        state.lastTick = date.ticksElapsed;
        state.decision = reason || 'AI started.';
        engines.roundMonitor.log(state.decision);
        engines.mainWindow.refresh();
        if (immediate && !context.paused)engines.centralEngine.cycle(false);
        return state.running;
    }

    function stop(reason) {
        try{engines.scenarioLearning.sample(true);}catch(e){}
        var hadProposal=engines.progressWatchdog.planningOwned();
        engines.centralEngine.cancelSuspended(reason);
        engines.corridorState.resetCorridor();
        engines.workScheduler.cancelPlanning();
        engines.designCache.designJob = null;
        var interrupted = engines.workScheduler.buildContinuation;
        engines.workScheduler.buildContinuation = null;
        if (state.busy||hadProposal){
            var r = engines.roundMonitor.latestRound();
            if(hadProposal&&r&&r.choice==='Pending'){r.choice='Stopped proposal';r.decision=[reason];}
            engines.roundMonitor.event(r, 'STOP', reason);
            engines.roundMonitor.outcome(r, 'Stopped / interrupted');
        }
        state.running = false;
        state.epoch++;
        if (interrupted)interrupted();
        state.decision = reason;
        engines.roundMonitor.log(reason);
    }

    function fail(e) {
        stop('Stopped: ' + String(e));
    }

    function finish() {
        engines.progressWatchdog.completed();
        engines.learningAccess.finish();
        state.busy = false;
        if (!state.dry)engines.parkStorage.persistPark();
        engines.mainWindow.refresh();
    }

    function resetPark() {
        try{engines.scenarioLearning.reset();}catch(e){}
        engines.centralEngine.cancelSuspended("Park changed");
        engines.progressWatchdog.reset();
        engines.learningAccess.finish();
        engines.corridorState.resetCorridor();
        engines.spaceAtlas.spaceAtlas = {sectors:{}, order:[], cursor:0, passes:0, surveyed:0, access:{}};
        state.running = false;
        state.epoch++;
        state.generation++;
        engines.updateCheck.resetUpdateCheck();
        engines.inventory.invalidateInventory();
        engines.inventory.catalogState = null;
        engines.inventory.catalogInventory = null;
        engines.inventory.catalogRound = 0;
        engines.inventory.catalogLastConsidered = {};
        engines.inventory.catalogStorageIssue = false;
        engines.inventory.catalogNote = 'Catalog: waiting for new park';
        state.storageLoaded = false;
        state.storageError = false;
        state.attempts = {};
        state.coasterSlots = {pending:0, other:{}};
        state.coasterSearchRounds = 0;
        state.placementPass = 0;
        state.layoutSeed = 0;
        state.growthRecoveryPending = false;
        state.recoveryStartsFirst = false;
        state.lastRideMonth = null;
        state.lastCoasterMonth = null;
        state.busy = false;
        state.snapshot = null;
        state.lastRepayMonth = null;
        state.lastBorrowMonth = null;
        state.failedBorrowMonth = null;
        state.failedBorrowUntil = 0;
        state.moneyCheatPending = false;
        state.financeRetryUntil = 0;
        state.marketingLedger = {};
        state.growthSamples = [];
        state.lastMarketingCheck = - 9999;
        state.marketingRetryUntil = 0;
        engines.pricing.priceCursor = 0;
        engines.pricing.priceHistory = {};
        engines.guestDemand.guestSample = null;
        engines.guestDemand.guestCursor = 0;
        state.lastPriceCheck = - 9999;
        state.cycles = 0;
        state.actions = 0;
        state.log = [];
        state.dry = false;
        state.built = 0;
        state.projects = 0;
        state.centres = [];
        state.anchorCache = {};
        state.areaPlan = {};
        delete state.acquisitionJournal;
        state.prepBlocked = {};
        state.expansionBlocked = {};
        state.growthFailures = {};
        state.growthTip = null;
        state.expansions = 0;
        state.expansionProject = null;
        delete state.pathCostEvidence;
        state.noSiteRounds = 0;
        state.rideDryRounds = 0;
        state.districtsSinceBuild = 0;
        state.spaceMisses = 0;
        state.constructionMisses = 0;
        state.alternativeChecks = {};
        state.lastLandMonth = null;
        state.landRetryUntil = 0;
        state.landing = null;
        state.incomplete = null;
        state.cooldown = {};
        state.cursor = 0;
        engines.zoneSurvey.globalZones = {};
        engines.mapSurvey.landPreview = null;
        state.blocked = {};
        state.buildNote = "Ready";
        engines.designCache.designJob = null;
        engines.workScheduler.buildContinuation = null;
        engines.workScheduler.planningContinuation = null;
        engines.workScheduler.planningWork = null;
        engines.maintenancePlanner.reviewOffset = engines.maintenancePlanner.urgentOffset = 0;
        engines.workScheduler.perf = {slices:0, peak:0, last:0, over:0, phase:"idle"};
        engines.libraryJobs.clearLibraryJobs();
        engines.layoutOriginality.layoutRevision = {};
        engines.coordinates.geometry = {};
        engines.designCache.freeDesignCache = {};
        engines.trackLibrary.localGeometryCache = {};
        engines.designCache.nativeDesignCooldown = {};
        state.designs = {};
        state.designArchive = {};
        state.rejectedLayouts = {};
        state.importFailures = {};
        state.seenLayouts = {};
        state.designGoals = {};
        state.bankFeedback = {};
        state.physicsFeedback = {};
        state.qualityHistory = {};
        state.trackCostQuotes = {};
        state.terrainRejects = {};
        state.supportRejects = {};
        state.failedFamilies = {};
        engines.failedFamilies.failedFamilyRevision++;
        state.boatPermit = false;
        state.lastReviewTick = 0;
        state.ownedRides = {};
        state.ownedPaths = {};
        state.maintenanceRetry = {};
        state.maintenanceErrors = {};
        state.recoveryReport = [];
        state.history = [];
        state.viewedRound = null;
        state.monitorPage = 0;
        state.follow = true;
        state.trace = [];
        state.tracePage = 0;
        state.researchNote = '';
        state.budgetNote = '';
        state.decision = 'New park: AI stopped. Press Start to run.';
        engines.mainWindow.refresh();
    }

    registerInitializer(585, function () {
        lastIdleSave = -99999;
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        fail: fail,
        finish: finish,
        get lastIdleSave() { return lastIdleSave; },
        set lastIdleSave(value) { lastIdleSave = value; },
        resetPark: resetPark,
        stop: stop,
        start: start,
        supported: supported
    });
}
