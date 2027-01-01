/*
 * Autonomous Park AI v0.22.0 – ui/researchWindow
 * Owns research window responsibilities.
 * Explicit dependencies: centralEngine, designCache, inventory, knowledgeWindow, libraryJobs, lifecycle, localTracks, mainWindow, moduleSettings, panelFramework, parkState, parkStorage
 * Private variables and functions remain in this motor closure.
 */
function createResearchWindowMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    function refreshResearch(){
        var w = state.researchWindow, inf = engines.panelFramework.panelInfo.researchWindow;
        if (!w || !inf)return;
        function t(n, v){
            var a = w.findWidget(n);
            if (a)a.text = String(v);
        }
        ['research', 'parkControl', 'selfReview', 'autoDemolish', 'pathCleanup', 'terrainWork', 'legacyTracks'].forEach(function(k){
            var a = w.findWidget(k);
            if (a)a.isChecked = state[k];
        });
        var ss = w.findWidget('sceneryMode');
        if (ss)ss.selectedIndex = state.sceneryMode;
        var ts = w.findWidget('trackSource');
        if (ts)ts.selectedIndex = state.trackSource;
        if (inf.pages[inf.page].title !== 'Decisions')return;
        var chosen = state.trackSource === 1 && (!engines.localTracks.localTracks || !engines.localTracks.localTracks.designs || !engines.localTracks.localTracks.designs.length) ? 'Prebuilt only: import local TD files first (Library Builder).':state.decision;
        var notes = [state.budgetNote || 'Run Analyse once to calculate budget.', state.researchNote || 'R&D not yet analysed.', engines.inventory.catalogNote, chosen], signature = notes.join('|') + '|' + state.trace.length + '|' + state.trace[0] + '|' + state.trace[state.trace.length - 1];
        // Preserve the live-scroll position and avoid rewrapping the whole trace on every build tick.
        if (inf.traceRef !== state.trace || inf.traceSignature !== signature){
            inf.traceRef = state.trace;
            inf.traceSignature = signature;
            inf.traceLines = engines.panelFramework.wrapText(notes.concat(state.trace), inf.fit.width);
        }
        var lines = inf.traceLines;
        var pages = Math.max(1, Math.ceil(lines.length / engines.panelFramework.researchRows));
        state.tracePage = Math.max(0, Math.min(state.tracePage, pages - 1));
        t('page', 'Page ' + (state.tracePage + 1) + '/' + pages);
        engines.panelFramework.updateList(w, 'decisionList', lines.slice(state.tracePage * engines.panelFramework.researchRows, (state.tracePage + 1) * engines.panelFramework.researchRows));
    }

    function openResearch(){
        if (state.researchWindow){
            engines.panelFramework.showExisting(state.researchWindow);
            return;
        }
        var fit = engines.panelFramework.fitPanel(312), top = 52, bottom = fit.height - 37;
        var controls = [
        ['trackSource', ''], ['sceneryMode', ''], ['legacyTracks', 'Allow tracked rides'], ['research', 'Automatic research funding & priorities'], ['parkControl', 'Automatic park open / close'], ['selfReview', 'Test and learn from own rides'], ['autoDemolish', 'Remove rejected AI rides'], ['pathCleanup', 'Remove unused AI paths'], ['terrainWork', 'Prepare land / remove trees']];
        var track = {type:'dropdown', name:'trackSource', x:8, y:228, width:304, height:18, items:['Track source: Mixed (custom-first)', 'Track source: Prebuilt only', 'Track source: Adaptive', 'Track source: Procedural only'], selectedIndex:state.trackSource, onChange:function(i){
                if (i < 0 || i > 3)return;
                if (state.running)engines.lifecycle.stop('Track source changed; restart AI.');
                state.trackSource = i;
                engines.moduleSettings.saveModules();
                state.expansionProject = null;
                state.alternativeChecks = {};
                engines.designCache.designJob = null;
                engines.libraryJobs.clearLibraryJobs();
                engines.mainWindow.refresh();
        }}, scenery = {type:'dropdown', name:'sceneryMode', x:8, y:105, width:304, height:18, items:['Track scenery: AI decides', 'Track scenery: Without', 'Track scenery: Prefer with'], selectedIndex:state.sceneryMode, onChange:function(i){
                if (state.running)engines.lifecycle.stop('Settings changed; restart AI.');
                state.sceneryMode = i;
                engines.moduleSettings.saveModules();
                engines.mainWindow.refresh();
        }};
        var groups = [{title:'Settings', rows:controls.map(function(f){
                if (f[0] === 'trackSource')return [track];
                if (f[0] === 'sceneryMode')return [scenery];
                return [engines.mainWindow.checkbox(f[0], f[1], 0, state[f[0]], function(v){
                    if (f[0] === 'legacyTracks'){
                        if (state.running)engines.lifecycle.stop('Settings changed; restart AI.');
                        engines.moduleSettings.setModule('legacyTracks',v);
                        engines.mainWindow.refresh();
                    }else engines.moduleSettings.setModule(f[0], v);
                })];
            })}];
        groups[0].rows.push([engines.mainWindow.button('resetImports', 'Reset imported track retry holds', 8, 0, 304, function(){
            if (state.running)engines.lifecycle.stop('Retry holds reset; restart AI.');
            state.importFailures = {};
            engines.designCache.nativeDesignCooldown = {};
            state.expansionProject = null;
            engines.parkStorage.persistPark();
            state.decision = 'Imported track retry holds cleared';
            engines.mainWindow.refresh();
        })]);
        var traceEnd = bottom - 30, traceList = engines.panelFramework.listView('decisionList', top, Math.max(20, traceEnd - top), fit);
        engines.panelFramework.researchRows = 40;
        // chunks scroll vertically; page buttons avoid endless dragging on touch.
        var tracePage = {title:'Decisions', widgets:[traceList, engines.mainWindow.button('previous', 'Text prev', 8, traceEnd + 2, 76, function(){
                state.tracePage = Math.max(0, state.tracePage - 1);
                refreshResearch();
            }), {type:'label', name:'page', x:88, y:traceEnd + 9, width:144, height:12, text:'', textAlign:'centred'}, engines.mainWindow.button('next', 'Text next', 236, traceEnd + 2, 76, function(){
                state.tracePage++;
                refreshResearch();
            })]};
        var pages = [tracePage].concat(engines.panelFramework.groupedPages(groups, top, bottom));
        delete engines.panelFramework.panelInfo.decisionListList;
        engines.panelFramework.openPaged('researchWindow', engines.mainWindow.WINDOW + '-decisions', 'AI decisions / R&D', fit, [engines.mainWindow.button('analyseDetails', 'Analyse once', 8, 20, 100, function(){
            engines.centralEngine.cycle(true);
        }), engines.mainWindow.button('rdView', 'Settings / trace', 112, 20, 100, function(){
            var inf = engines.panelFramework.panelInfo.researchWindow;
            engines.panelFramework.setPanelPage('researchWindow', inf.page === 0 ? 1:0);
        }), engines.mainWindow.button('rdKnowledge','Learning',216,20,96,engines.knowledgeWindow.open)], pages);
        refreshResearch();
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        openResearch: openResearch,
        refreshResearch: refreshResearch
    });
}
