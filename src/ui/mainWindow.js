/*
 * Autonomous Park AI v0.22.0 – ui/mainWindow
 * Owns main window responsibilities.
 * Explicit dependencies: centralEngine, config, designCache, inventory, knowledgeWindow, lifecycle, moduleSettings, moduleWindow, monitorWindow, panelFramework, parkState, parkStorage, researchWindow, rideQuota, roundMonitor, updateCheck, workScheduler
 * Private variables and functions remain in this motor closure.
 */
function createMainWindowMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    var WINDOW;

    function updateActivity(){
        var inf = engines.panelFramework.panelInfo.window;
        if (inf && inf.pages[inf.page].title === 'Activity')engines.panelFramework.updateList(state.window, 'activityList', engines.panelFramework.wrapText(state.log.length ? state.log:['No activity yet.'], inf.fit.width));
    }

    function refresh() {
        engines.knowledgeWindow.refreshThrottled();
        engines.researchWindow.refreshResearch();
        engines.monitorWindow.refreshMonitor();
        engines.moduleWindow.refreshModules();
        // Independent, optional history panel must not interrupt automation.
        try{engines.scenarioLearning.refresh();}catch(e){}
        var w = state.window;
        if (!w) return;
        var s = state.snapshot;
        function text(name, value) {
            var widget = w.findWidget(name);
            if (widget) widget.text = value;
        }
        text('update', engines.updateCheck.updateStatus);
        text('status', (state.running ? 'RUNNING' : 'STOPPED') + (state.dry ? ' / ANALYSE ONLY' : ' / LIVE') + (state.busy ? ' / BUSY' : ''));
        text('park', s ? 'Guests: ' + s.guests + ' | Rating: ' + s.rating + '/999' : 'Guests: - | Rating: -');
        text('cash', s ? (s.noMoney ? 'No-money park' : 'Cash: ' + engines.config.money(s.cash) + ' | Loan: ' + engines.config.money(s.loan)) : 'Cash: - | Loan: -');
        text('rides', s ? 'Rides: ' + s.openRides + '/' + s.rides + ' open | Shops: ' + s.shops + ' | Litter: ' + s.litter : 'Rides: - | Shops: - | Litter: -');
        text('staff', s ? 'Staff H:' + s.staff.handyman + ' M:' + s.staff.mechanic + ' S:' + s.staff.security + ' E:' + s.staff.entertainer : 'Staff: -');
        text('stats', 'Cycles: ' + state.cycles + ' | Actions: ' + state.actions);
        text('decision', (engines.workScheduler.planningContinuation ? state.buildNote:state.recoveryReport.length ? state.recoveryReport[0]:engines.designCache.designJob ? 'Designing ' + engines.designCache.designJob.job.progress():state.decision).substring(0, 62));
        var p = engines.config.PROFILES[state.profile];
        text('buildstats', engines.rideQuota.quotaText());
        text('moduleState', (state.autonomous ? 'AI ON':'AI OFF') + ' | Loans ' + (engines.moduleSettings.autoLoans() ? 'ON':'OFF') + ' | Price ' + (engines.moduleSettings.pricingEnabled() ? 'ON':'OFF') + ' | ATM ' + (state.atm ? 'ON':'OFF'));
        ['staffing', 'finance', 'borrowing', 'building'].forEach(function(k){
            var a = w.findWidget(k);
            if (a)a.isChecked = state[k];
        });
        var profile = w.findWidget('profile');
        if (profile) profile.selectedIndex = state.profile;
        var operation=w.findWidget('operationMode'),policy=w.findWidget('scenarioLearning');
        if(operation)operation.selectedIndex=engines.scenarioLearning.operation();
        if(policy)policy.selectedIndex=engines.scenarioLearning.learningPolicy();
        text('toggle', state.running ? 'Stop automation' : 'Start automation');
        var dry = w.findWidget('dry');
        if (dry) dry.isChecked = state.dry;
        updateActivity();
    }

    function label(name, y) {
        return { type: 'label', name: name, x: 8, y: y, width: 304, height: 12, text: '' };
    }

    function button(name, text, x, y, width, fn) {
        return { type: 'button', name: name, text: text, x: x, y: y, width: width, height: 26, onClick: fn };
    }

    function checkbox(name, text, y, value, fn) {
        return { type: 'checkbox', name: name, text: text, x: 8, y: y, width: 304, height: 18, isChecked: value, onChange: fn };
    }

    function openWindow() {
        if (state.window){
            engines.panelFramework.showExisting(state.window);
            return;
        }
        var fit = engines.panelFramework.fitPanel(360), compact=fit.height<215, top = compact?122:164, bottom = fit.height - 37;
        var fixed = [label('status', 20),
        button('toggle', 'Start automation', 8, 108, 148, function () {
            if (state.running) {
                engines.lifecycle.stop('Stopped by player.');
                return;
            }
            if(engines.trainingAcademy.active()){engines.roundMonitor.log("Finish or cancel Training Academy session first.");engines.trainingWindow.open();return;}
            engines.lifecycle.start('AI started.',true);
        }),
        button('analyse', 'Analyse once', 164, 37, 148, function(){
            engines.centralEngine.cycle(true);
        }),
        button('modules', 'Modules', 8, 68, 59, engines.moduleWindow.openModules),
        button('details', 'R&D', 69, 68, 59, engines.researchWindow.openResearch),
        button('monitor', 'Monitor', 130, 68, 59, engines.monitorWindow.openMonitor),
        button('knowledge','Learning',191,68,59,engines.knowledgeWindow.open),
        button('scenario','Scenario',252,68,60,engines.scenarioLearning.open)];
        // Start/Stop and all three menu entrances stay visible on every page.
        fixed[1].y = 37;
        var groups = [{title:'Overview', rows:[['update', 'park', 'cash', 'rides', 'staff', 'stats', 'buildstats', 'decision', 'moduleState'].map(function(n){
                return label(n, 0);
            })]},
        {title:'Quick settings', rows:[
            [checkbox('dry', 'Analyse only (no game changes)', 0, state.dry, function(v){
                if (state.running)engines.lifecycle.stop('Mode changed; restart AI.');
                state.dry = v;
                refresh();
            })],
            [checkbox('staffing', 'Automatic staffing', 0, state.staffing, function(v){
                engines.moduleSettings.setModule('staffing', v);
            })],
            [checkbox('finance', 'Automatic loan repayment', 0, state.finance, function(v){
                engines.moduleSettings.setModule('finance', v);
            })],
            [checkbox('borrowing', 'Automatic project loan borrowing', 0, state.borrowing, function(v){
                engines.moduleSettings.setModule('borrowing', v);
            })],
            [checkbox('building', 'Automatic rides, shops & paths', 0, state.building, function(v){
                engines.moduleSettings.setModule('building', v);
            })]
            ]}];
        fixed.push({type:'label', x:8, y:101, width:80, height:12, text:'AI style:', name:'profileLabel'}, {type:'dropdown', name:'profile', x:90, y:98, width:222, height:18, items:engines.config.PROFILES.map(function(p){
                return p.name;
            }), selectedIndex:state.profile, onChange:function(i){
                if (i < 0 || i >= engines.config.PROFILES.length || i === state.profile)return;
                if (state.running) engines.lifecycle.stop('Style changed; restart AI.');
                state.profile = i;
                engines.moduleSettings.saveModules();
                refresh();
        }});
        var scenarioControls=[{type:'label',x:8,y:122,width:110,height:12,text:'AI mode:'},
            {type:'dropdown',name:'operationMode',x:120,y:119,width:192,height:18,items:engines.scenarioLearning.MODES,selectedIndex:engines.scenarioLearning.operation(),onChange:engines.scenarioLearning.setMode},
            {type:'label',x:8,y:143,width:110,height:12,text:'Scenario learning:'},
            {type:'dropdown',name:'scenarioLearning',x:120,y:140,width:192,height:18,items:engines.scenarioLearning.POLICIES,selectedIndex:engines.scenarioLearning.learningPolicy(),onChange:engines.scenarioLearning.setPolicy}];
        if(compact){groups.unshift({title:'Scenario settings',rows:[scenarioControls.slice(0,2),scenarioControls.slice(2)]});}
        else fixed=fixed.concat(scenarioControls);
        var overview=groups[compact?1:0];
        overview.rows = overview.rows[0].map(function(d){
            return [d];
        });
        var pages = engines.panelFramework.groupedPages(groups, top, bottom);
        pages.push({title:'Activity', widgets:[engines.panelFramework.listView('activityList', top, Math.max(20, bottom - top), fit)]});
        delete engines.panelFramework.panelInfo.activityListList;
        engines.panelFramework.openPaged('window', WINDOW, 'Autonomous Park AI v' + engines.config.VERSION + ' - Recovery', fit, fixed, pages);
        refresh();
    }

    registerInitializer(1, function () {
        WINDOW = 'autonomous-park-ai';
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        button: button,
        checkbox: checkbox,
        label: label,
        openWindow: openWindow,
        refresh: refresh,
        get WINDOW() { return WINDOW; }
    });
}
