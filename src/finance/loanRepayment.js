/*
 * Autonomous Park AI v0.22.0 – finance/loanRepayment
 * Owns loan repayment responsibilities.
 * Explicit dependencies: actionGateway, config, lifecycle, moduleSettings, parkState, parkStorage, reserves, scenario
 * Private variables and functions remain in this motor closure.
 */
function createLoanRepaymentMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    function financePlan(s) {
        function blocked(reason){
            state.trace.push('Loan repayment blocked: ' + reason);
            return null;
        }
        if (!engines.moduleSettings.autoLoans() || !state.finance)return blocked('disabled');
        if (s.noMoney || !Number.isSafeInteger(s.loan) || s.loan <= 0)return blocked(s.noMoney ? 'no-money park':'no outstanding loan');
        if (!Number.isSafeInteger(s.cash) || !Number.isInteger(s.month) || s.month < 0)return blocked('invalid finance data');
        if (date.ticksElapsed < state.financeRetryUntil)return blocked('native loan retry cooldown');
        var reserve = engines.reserves.financeReserve(s), free = Math.max(0, s.cash - reserve), cheat = state.moneyCheatPending && free >= s.loan;
        if (!cheat){
            // The first completed profitable month qualifies, including Year 1.
            if (state.lastBorrowMonth === s.month)return blocked('borrowed for a project this month');
            if (state.lastRepayMonth === s.month)return blocked('monthly repayment already completed');
            if (engines.moduleSettings.autoBuild() && (state.expansionProject||engines.districtAcquisition.hasPending()))return blocked('reserved expansion project; keep its construction funds');
            var objective=engines.scenario.scenarioStrategy(s);
            if(engines.moduleSettings.autoBuild()&&objective.valueUrgent&&!(objective.o.type==='repayLoanAndParkValue'&&park.value>=objective.o.value))return blocked('park value objective under pressure; preserve investment liquidity');
            var profit = engines.reserves.operatingProfit(s.month);
            if (profit === null)return blocked('previous completed month unavailable');
            state.trace.push('Previous completed month operating result: ' + engines.config.money(profit) + ' | repayment dependent on free cash and operating buffer');
            if (profit <= 0 && free < Math.max(s.loan, reserve * 2))return blocked('loss-making park; retain liquidity');
        }
        var goal = engines.scenario.scenarioObjective(), surplus = Math.max(0, free), target = cheat || goal.type === 'repayLoanAndParkValue' && park.value >= goal.value ? s.loan:Math.min(s.loan, Math.max(Math.max(0,engines.reserves.operatingProfit(s.month)||0)*[.5,.75,1][state.profile],surplus*[.22,.45,.9][state.profile]));
        var amount = Math.floor(Math.min(target, free));
        // Native action supports arbitrary integer money amounts. Use adaptive
        // precision to avoid repeatedly quoting different pennies during a live park.
        if(!cheat&&amount<s.loan&&amount>0){
            var step=Math.max(1,Math.pow(10,Math.max(0,Math.floor(Math.log(amount)/Math.LN10)-1)));
            amount=Math.floor(amount/step)*step;
        }
        if (amount <= 0)return blocked('cash reserve + R&D ' + engines.config.money(reserve) + ' would be breached');
        return {action:'parksetloan', args:{value:s.loan - amount}, label:'Repay loan: ' + engines.config.money(amount) + (cheat ? ' (detected money cheat; full balance)':amount === s.loan ? ' (full balance)':' (monthly payment)'), month:s.month, repayment:amount, cheat:cheat};
    }

    function observeMoneyCheat(e){
        // Native v0.5.8 CheatType: addMoney=16, setMoney=17. Observe only successful player actions;
        // never invoke a cheat ourselves. A manually added loan is not a money cheat.
        if (!engines.lifecycle.supported() || !e || e.action !== 'cheatset' || !e.args || !e.result || !engines.actionGateway.validResult(e.result) || [16, 17].indexOf(e.args.type) < 0 || !(e.args.param1 > 0))return;
        engines.parkStorage.restorePark();
        if (park.getFlag('noMoney') || !(park.bankLoan > 0))return;
        state.moneyCheatPending = true;
        engines.parkStorage.persistPark();
        state.trace.unshift('Money cheat observed; full repayment eligible when affordable');
    }

    function financeSnapshot(){
        return {cash:park.cash, loan:park.bankLoan, maxLoan:park.maxBankLoan, noMoney:park.getFlag('noMoney'), month:date.monthsElapsed};
    }

    function deferFailedProjectCredit(){
        state.failedBorrowMonth = date.monthsElapsed;
        state.failedBorrowUntil = date.ticksElapsed + 800;
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        deferFailedProjectCredit: deferFailedProjectCredit,
        financePlan: financePlan,
        financeSnapshot: financeSnapshot,
        observeMoneyCheat: observeMoneyCheat
    });
}
