/*
 * Autonomous Park AI v0.22.0 – finance/projectCredit
 * Owns project credit responsibilities.
 * Explicit dependencies: actionGateway, config, loanRepayment, moduleSettings, parkState, parkStorage, reserves, roundMonitor, scenario
 * Private variables and functions remain in this motor closure.
 */
function createProjectCreditMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    function loanRoom(s){
        var goal = engines.scenario.scenarioObjective();
        if (goal.type === 'repayLoanAndParkValue' && park.value >= goal.value)return 0;
        if (!engines.moduleSettings.autoLoans() || !state.borrowing || s.noMoney || !Number.isInteger(s.month) || s.month < 0 || !Number.isSafeInteger(s.cash) || !Number.isSafeInteger(s.loan) || s.loan < 0 || !Number.isSafeInteger(s.maxLoan) || s.maxLoan <= s.loan || state.lastRepayMonth === s.month || (state.failedBorrowMonth === s.month && date.ticksElapsed < state.failedBorrowUntil) || date.ticksElapsed < state.financeRetryUntil)return 0;
        if (state.moneyCheatPending && s.cash - engines.reserves.financeReserve(s) >= s.loan && s.loan > 0)return 0;
        var room=s.maxLoan-s.loan, profit=engines.reserves.operatingProfit(s.month), reserve=engines.reserves.cashReserve(s);
        var capacity=Math.max(0,s.cash-reserve)+Math.max(0,profit||0)*[2,4,8][state.profile];
        var fraction=[.25,.55,1][state.profile];
        if(profit!==null&&profit<0)fraction*=.5;
        if(engines.scenario.scenarioGrowthNeeded(s))fraction=Math.min(1,fraction+.2);
        // Larger viable projects may use more of the native credit line; no fixed euro cap.
        return Math.min(room,Math.max(0,Math.floor(room*fraction+capacity*.35)));
    }

    function roundLoan(deficit, room){
        if (!(deficit > 0) || room < deficit)return 0;
        // Native ParkSetLoan accepts any nonnegative integer money amount. Round
        // small shortfalls finely and large ones coarsely, always within native credit.
        var step=Math.max(1,Math.pow(10,Math.max(0,Math.floor(Math.log(deficit)/Math.LN10)-1)));
        return Math.min(room, Math.ceil(deficit / step) * step);
    }

    function loanPlanning(s, base){
        if (s.noMoney || !engines.moduleSettings.autoLoans() || !state.borrowing || !Number.isSafeInteger(s.cash))return {budget:base, base:base, room:0, available:base, enabled:false};
        var room = loanRoom(s), available = s.cash - engines.reserves.loanProjectReserve(s);
        return {budget:Math.max(base, Math.max(0, available + room)), base:base, room:room, available:available, enabled:true};
    }

    function projectFunding(fin, cost){
        if (!fin.enabled)return cost <= fin.base ? {rank:0, budget:fin.base, finance:null}:null;
        if (cost > fin.budget)return null;
        var deficit = Math.max(0, cost - fin.available), credit = roundLoan(deficit, fin.room);
        if (deficit > 0 && !credit)return null;
        return {rank:cost <= fin.base ? 0:credit ? 2:1, budget:fin.budget, finance:{estimate:cost, loanLimit:fin.room, borrowed:0, expected:credit}};
    }

    // Called only for a selected concrete construction, before starting it or a quoted mandatory
    // step. It borrows the rounded shortfall, never the entire available credit line.
    function fundProject(plan, required, spent, round, alive, done){
        if (!plan.finance || park.getFlag('noMoney')){
            done(true);
            return;
        }
        var f = plan.finance, s = engines.loanRepayment.financeSnapshot(), reserve = engines.reserves.loanProjectReserve(s);
        if (!alive() || !Number.isSafeInteger(required) || required < 0 || spent + required > plan.budget){
            done(false, 'project budget or lifecycle changed');
            return;
        }
        var deficit = Math.max(0, required - (s.cash - reserve));
        if (!deficit){
            done(true);
            return;
        }
        var remaining = Math.max(0, f.loanLimit - f.borrowed), room = Math.min(remaining, loanRoom(s)), amount = roundLoan(deficit, room);
        if (!amount){
            done(false, 'need ' + engines.config.money(deficit) + '; loan limit, monthly lock or reserve');
            return;
        }
        var args = {value:s.loan + amount}, month = s.month, generation = state.generation;
        function defer(reason){
            state.financeRetryUntil = date.ticksElapsed + 800;
            engines.roundMonitor.event(round, 'LOAN DEFERRED', reason);
            done(false, reason);
        }
        engines.roundMonitor.event(round, 'LOAN QUERY', plan.label + ' | need ' + engines.config.money(deficit) + ' | request ' + engines.config.money(amount) + ' | keep ' + engines.config.money(reserve));
        try{
            context.queryAction('parksetloan', args, function(q){
                try{
                    if (generation !== state.generation)return;
                    if (!alive()){
                        done(false, 'loan query interrupted');
                        return;
                    }
                    var live = engines.loanRepayment.financeSnapshot(), liveReserve = engines.reserves.loanProjectReserve(live), need = Math.max(0, required - (live.cash - liveReserve));
                    if (!need){
                        done(true);
                        return;
                    }
                    if (!engines.actionGateway.validResult(q)){
                        defer('native loan rejected: ' + engines.actionGateway.errorText(q));
                        return;
                    }
                    if (live.month !== month || live.loan !== s.loan || roundLoan(need, Math.min(remaining, loanRoom(live))) !== amount || args.value > live.maxLoan){
                        done(false, 'loan quote stale; cash, debt or limit changed');
                        return;
                    }
                    engines.roundMonitor.event(round, 'LOAN EXECUTE', 'Borrow ' + engines.config.money(amount) + ' for ' + plan.label);
                    context.executeAction('parksetloan', args, function(r){
                        try{
                            if (generation !== state.generation)return;
                            if (!engines.actionGateway.validResult(r) || park.bankLoan !== args.value){
                                defer('loan execution not verified: ' + engines.actionGateway.errorText(r));
                                return;
                            }
                            f.borrowed += amount;
                            state.lastBorrowMonth = date.monthsElapsed;
                            state.moneyCheatPending = false;
                            state.actions++;
                            engines.parkStorage.persistPark();
                            engines.roundMonitor.event(round, 'LOAN VERIFIED', 'Borrowed ' + engines.config.money(amount) + ' | balance ' + engines.config.money(park.bankLoan) + ' | cash ' + engines.config.money(park.cash));
                            if (!alive()){
                                engines.loanRepayment.deferFailedProjectCredit();
                                engines.parkStorage.persistPark();
                                done(false, 'loan accepted; project interrupted, cash retained');
                                return;
                            }
                            if (park.cash - required < engines.reserves.loanProjectReserve(engines.loanRepayment.financeSnapshot())){
                                done(false, 'cash changed after approved loan');
                                return;
                            }
                            done(true);
                        }catch (e){
                            defer(String(e));
                        }
                    });
                }catch (e){
                    defer(String(e));
                }
            });
        }catch (e){
            defer(String(e));
        }
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        fundProject: fundProject,
        loanPlanning: loanPlanning,
        projectFunding: projectFunding
    });
}
