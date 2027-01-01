/*
 * Autonomous Park AI v0.22.0 – ui/monitorWindow
 * Owns monitor window responsibilities.
 * Explicit dependencies: centralEngine, coasterMix, corridorState, inventory, knowledgeWindow, landSearchState, libraryJobs, liveRideObserver, mainWindow, networkExpansion, panelFramework, parkState, roundMonitor, workScheduler
 * Private variables and functions remain in this motor closure.
 */
function createMonitorWindowMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    // Live monitor: newest decision follows automatically; pause following to inspect history.
    function viewedRound(){
        var h = state.history;
        if (!h.length)return null;
        if (state.follow)return h[h.length - 1];
        for (var i = 0; i < h.length; i++)if (h[i].id === state.viewedRound)return h[i];
        state.viewedRound = h[0].id;
        return h[0];
    }

    function wrapMonitor(lines){
        return engines.panelFramework.wrapText(lines, engines.panelFramework.panelInfo.monitor ? engines.panelFramework.panelInfo.monitor.fit.width:320);
    }

    function refreshMonitor(){
        var w = state.monitor;
        if (!w)return;
        var r = viewedRound();
        function t(n, v){
            var a = w.findWidget(n);
            if (a)a.text = String(v);
        }
        t('monStatus', (state.follow ? 'FOLLOW LIVE':'HISTORY') + ' | ' + (state.running ? 'AI running':'AI stopped'));
        t('monRound', r ? 'Round ' + r.id + ' | tick ' + r.tick + ' | ' + r.mode:'No decisions yet');
        t('monProfile', r ? r.profile + ' | ' + (state.follow && r === engines.roundMonitor.latestRound() && r.choice === 'Pending' && engines.workScheduler.planningContinuation ? state.buildNote:r.outcome).substring(0, 32):'Press Analyse once or Start AI');
        var liveRecovery = state.follow && state.monitorMode === 0 && state.recoveryReport.length ? ['LIVE RECOVERY: ' + Object.keys(state.ownedRides).filter(function(k){
            var a = state.ownedRides[k];
            return !!(a.failureObserved || a.retire);
        }).length + ' pending'].concat(state.recoveryReport):[];
        var watchdog=state.follow&&state.monitorMode===0?engines.progressWatchdog.status():'';if(watchdog)liveRecovery.push(watchdog);
        var landBG=state.follow&&state.monitorMode===0?engines.landSearchState.status():'';
        if(landBG)liveRecovery.push(landBG);
        if(state.follow&&state.monitorMode===0)liveRecovery.push(engines.engineCoordinator.status(),engines.acquisitionAvailability.status());
        var networkBG=state.follow&&state.monitorMode===0?engines.networkExpansion.status():'';
        var investment=state.follow&&state.monitorMode===0?engines.districtStrategy.status():'';
        if(investment)liveRecovery.push(investment);
        if(networkBG)liveRecovery.push(networkBG);
        if(state.follow&&state.monitorMode===0){var mix=engines.coasterMix.advice(state.snapshot);liveRecovery.push('Coaster mix '+mix.coasters+'/'+mix.count+' | 1 in '+mix.n+' target | '+mix.source);}
        if(state.follow&&state.monitorMode===0&&state.observeTracks&&state.globalLearning)liveRecovery.push(engines.liveRideObserver.summary());
        var goal=state.follow&&state.monitorMode===0?engines.scenario.missionStatus(true):'';
        var lines;
        if (r && state.monitorMode === 0){
            if (r._wrapDecision !== r.decision || r._wrapChoice !== r.choice || r._wrapWidth !== engines.panelFramework.panelInfo.monitor.fit.width){
                r._wrapWidth = engines.panelFramework.panelInfo.monitor.fit.width;
                r._wrapDecision = r.decision;
                r._wrapChoice = r.choice;
                r._wrapLines = wrapMonitor(['Chosen: ' + r.choice].concat(r.decision));
            }
            lines = liveRecovery.length ? wrapMonitor(liveRecovery).concat(r._wrapLines):r._wrapLines;
            if (state.follow && r === engines.roundMonitor.latestRound() && r.choice === 'Pending' && engines.workScheduler.planningContinuation){
                lines = wrapMonitor(['Chosen: Pending', state.buildNote, engines.engineCoordinator.status(),engines.acquisitionAvailability.status(),engines.inventory.catalogNote].concat(watchdog?[watchdog]:[]).concat(investment?[investment]:[]).concat(networkBG?[networkBG]:[]).concat(landBG?[landBG]:[]).concat((engines.workScheduler.perf.phase === 'district corridor search' || engines.workScheduler.perf.phase === 'expansion search' && engines.corridorState.corridorPending) && engines.corridorState.growthNote ? [engines.corridorState.growthNote]:[]).concat(['Track index: ' + engines.libraryJobs.libraryJobs.reduce(function(n, j){
                    return n + j.records.length - j.at;
                }, 0) + ' queued', 'Work: ' + engines.workScheduler.perf.phase + ' | ' + engines.workScheduler.perf.slices + ' slices']));
            }
        }else lines = wrapMonitor(r ? (state.monitorMode === 2 ? (r.failureSummary || ['No recorded construction failure in this round.']):r.events):liveRecovery);
        if(goal)lines=wrapMonitor([goal]).concat(lines);
        var pages = Math.max(1, Math.ceil(lines.length / engines.panelFramework.monitorRows));
        state.monitorPage = Math.max(0, Math.min(state.monitorPage, pages - 1));
        t('monPage', (state.monitorPage + 1) + '/' + pages + ' | ' + (state.monitorMode === 2 ? 'Failure':state.monitorMode === 0 ? 'Decisions':'Execution'));
        t('monFollow', state.follow ? 'Freeze history':'Follow live');
        t('monMode', state.monitorMode === 0 ? 'Show execution':'Show decisions');
        for (var i = 0; i < engines.panelFramework.monitorRows; i++)t('monLine' + i, lines[state.monitorPage * engines.panelFramework.monitorRows + i] || '');
    }

    function moveRound(delta){
        var r = viewedRound();
        if (!r)return;
        var h = state.history, i = h.indexOf(r);
        state.follow = false;
        state.viewedRound = h[Math.max(0, Math.min(h.length - 1, i + delta))].id;
        state.monitorPage = 0;
        refreshMonitor();
    }

    function openMonitor(){
        if (state.monitor){
            engines.panelFramework.showExisting(state.monitor);
            return;
        }
        var fit = engines.panelFramework.fitPanel(312), bar = fit.height - 60, top = 116;
        var ws = [engines.mainWindow.label('monStatus', 20), engines.mainWindow.label('monRound', 33), engines.mainWindow.label('monProfile', 46),
        engines.mainWindow.button('monOlder', 'Older round', 8, 60, 98, function(){
            moveRound( - 1);
        }), engines.mainWindow.button('monNewer', 'Newer round', 111, 60, 98, function(){
            moveRound(1);
        }), engines.mainWindow.button('monFollow', 'Freeze history', 214, 60, 98, function(){
            var r = viewedRound();
            state.follow = !state.follow;
            if (r)state.viewedRound = r.id;
            state.monitorPage = 0;
            refreshMonitor();
        }),
        engines.mainWindow.button('monMode', 'Show execution', 8, 87, 148, function(){
            state.monitorMode = state.monitorMode === 0 ? 1:0;
            state.monitorPage = 0;
            refreshMonitor();
        }), engines.mainWindow.button('monAnalyse', 'Analyse once', 164, 87, 148, function(){
            engines.centralEngine.cycle(true);
        })];
        engines.panelFramework.monitorRows = Math.max(1, Math.floor((bar - top - 3) / 13));
        for (var i = 0; i < engines.panelFramework.monitorRows; i++)ws.push(engines.mainWindow.label('monLine' + i, top + i * 13));
        ws.push(engines.mainWindow.button('monPrev', 'Previous', 8, bar, 76, function(){
            state.monitorPage--;
            refreshMonitor();
        }));
        ws.push({type:'label', name:'monPage', x:88, y:bar + 7, width:144, height:12, text:'', textAlign:'centred'});
        ws.push(engines.mainWindow.button('monNext', 'Next', 236, bar, 76, function(){
            state.monitorPage++;
            refreshMonitor();
        }));
        ws.push(engines.mainWindow.button('monFailure', 'Last failure', 8, fit.height - 31, 148, function(){
            var h = state.history.filter(function(r){
                return !!r.failureSummary;
            });
            if (!h.length){
                state.monitorMode = 2;
                state.monitorPage = 0;
                refreshMonitor();
                return;
            }
            state.follow = false;
            state.viewedRound = h[h.length - 1].id;
            state.monitorMode = 2;
            state.monitorPage = 0;
            refreshMonitor();
        }));
        ws.push(engines.mainWindow.button('monKnowledge','Learning',164,fit.height-31,148,engines.knowledgeWindow.open));
        engines.panelFramework.panelInfo.monitor = {fit:fit};
        state.monitor = ui.openWindow({classification:engines.mainWindow.WINDOW + '-monitor', title:'AI live monitor', width:fit.width, height:fit.height, x:fit.x, y:fit.y, widgets:ws.map(function(w){
                return engines.panelFramework.scalePanelWidget(w, fit);
            }), onClose:function(){
                state.monitor = null;
                delete engines.panelFramework.panelInfo.monitor;
        }});
        refreshMonitor();
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        openMonitor: openMonitor,
        refreshMonitor: refreshMonitor,
        wrapMonitor: wrapMonitor
    });
}
