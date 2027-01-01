/*
 * Autonomous Park AI v0.22.0 – core/actionGateway
 * Native query/execute gateway for ordinary park actions.
 * Explicit dependencies: lifecycle, loanRepayment, parkAnalysis, parkControl, parkState, parkStorage, research, reserves, roundMonitor, staffing
 * Private variables and functions remain in this motor closure.
 */
function createActionGatewayMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    function validResult(r) {
        return !!r && (r.error === undefined || r.error === 0);
    }

    function errorText(r) {
        return r ? String(r.errorMessage && r.errorTitle && r.errorMessage !== r.errorTitle ? r.errorTitle + ': ' + r.errorMessage:r.errorMessage || r.errorTitle || r.error || 'Unknown') : 'No result';
    }

    // Action Gateway: query then execute, prevent overlap; invalidate callbacks on Stop/map change.
    function execute(plan) {
        if(!engines.scenarioLearning.allowed(plan)){engines.lifecycle.finish();return;}
        var epoch = state.epoch, generation = state.generation, round = engines.roundMonitor.latestRound();
        var staffAction=plan.action==='staffhire'||plan.action==='stafffire'||plan.action==='staffsetpatrolarea';
        state.busy = true;
        engines.roundMonitor.outcome(round, 'Executing');
        engines.roundMonitor.event(round, 'QUERY', plan.action);
        try {
            context.queryAction(plan.action, plan.args, function (q) {
                try {
                    if (epoch !== state.epoch || !state.running || !engines.lifecycle.supported() || context.paused) {
                        engines.roundMonitor.event(round, 'SKIP', 'Query returned after stop, pause or park change');
                        engines.roundMonitor.outcome(round, 'Interrupted');
                        engines.lifecycle.finish();
                        return;
                    }
                    engines.roundMonitor.event(round, 'QUOTE', plan.action + ' | ' + (validResult(q) ? engines.roundMonitor.quoteText(q):errorText(q)));
                    if (!validResult(q)) {
                        engines.roundMonitor.outcome(round, 'Query rejected');
                        engines.roundMonitor.event(round, 'FAILED', errorText(q));
                        if (plan.action === 'parksetloan'){
                            state.financeRetryUntil = date.ticksElapsed + 800;
                            engines.lifecycle.finish();
                            engines.roundMonitor.log('Loan repayment deferred: ' + errorText(q));
                            return;
                        }
                        if(staffAction){engines.staffing.defer();engines.lifecycle.finish();return;}
                        engines.lifecycle.finish();
                        engines.lifecycle.stop('Query rejected: ' + errorText(q));
                        return;
                    }
                    // Revalidate the budget and chosen action after asynchronous query.
                    var fresh = engines.parkAnalysis.analyse();
                    var oldTrace = state.trace.slice();
                    var current = staffAction ? engines.staffing.staffingPlan(fresh):plan.action === 'parksetloan' ? engines.loanRepayment.financePlan(fresh):plan.action === 'parksetresearchfunding' ? engines.research.researchPlan(fresh):engines.parkControl.parkPlan(fresh);
                    state.trace = oldTrace;
                    if (!current || current.action !== plan.action || JSON.stringify(current.args) !== JSON.stringify(plan.args)) {
                        engines.roundMonitor.event(round, 'SKIP', 'Park changed; plan discarded');
                        engines.roundMonitor.outcome(round, 'Discarded');
                        engines.lifecycle.finish();
                        engines.roundMonitor.log('Park changed; plan discarded.');
                        return;
                    }
                    var reserve = plan.action === 'parksetresearchfunding' || plan.action === 'parksetparameter' ? 0:plan.action === 'parksetloan' ? engines.reserves.financeReserve(fresh):engines.reserves.financeReserve(fresh);
                    if (!fresh.noMoney && (typeof q.cost === 'number' && q.cost > 0 && fresh.cash - q.cost < reserve)) {
                        engines.roundMonitor.event(round, 'FAILED', 'Cash reserve');
                        engines.roundMonitor.outcome(round, 'Budget rejected');
                        engines.lifecycle.finish();
                        engines.lifecycle.stop('Action would exceed cash reserve.');
                        return;
                    }
                    engines.roundMonitor.event(round, 'EXECUTE', plan.action + ' | ' + JSON.stringify(plan.args));
                    context.executeAction(plan.action, plan.args, function (r) {
                        try {
                            if (generation !== state.generation)return;
                            if (plan.action === 'parksetloan'){
                                if (!validResult(r) || park.bankLoan !== plan.args.value || plan.args.value >= fresh.loan){
                                    state.financeRetryUntil = date.ticksElapsed + 800;
                                    engines.roundMonitor.event(round, 'FAILED', 'Native repayment not verified: ' + errorText(r));
                                    engines.roundMonitor.outcome(round, 'Loan deferred');
                                    engines.lifecycle.finish();
                                    engines.roundMonitor.log('Loan repayment not verified; retry later');
                                    return;
                                }
                                state.lastRepayMonth = date.monthsElapsed;
                                if (park.bankLoan === 0)state.moneyCheatPending = false;
                                engines.parkStorage.persistPark();
                            }
                            if (epoch !== state.epoch) {
                                engines.roundMonitor.event(round, 'LATE RESULT', plan.action + ' | ' + (validResult(r) ? 'accepted':'rejected'));
                                engines.lifecycle.finish();
                                return;
                            }
                            if(staffAction&&validResult(r))engines.staffing.onResult(plan,r);
                            if (!validResult(r)) {
                                if(staffAction){engines.staffing.defer();engines.lifecycle.finish();return;}
                                engines.roundMonitor.event(round, 'FAILED', errorText(r));
                                engines.roundMonitor.outcome(round, 'Rejected');
                                engines.lifecycle.finish();
                                engines.lifecycle.stop('Action rejected: ' + errorText(r));
                                return;
                            }
                            state.actions++;
                            state.snapshot = engines.parkAnalysis.analyse();
                            state.decision = 'Done: ' + plan.label;
                            engines.roundMonitor.event(round, 'OK', plan.label);
                            engines.roundMonitor.outcome(round, 'Completed');
                            engines.lifecycle.finish();
                            engines.roundMonitor.log(state.decision);
                        } catch (e) {
                            engines.roundMonitor.event(round, 'ERROR', String(e));
                            engines.roundMonitor.outcome(round, 'Error');
                            engines.lifecycle.finish();
                            engines.lifecycle.fail(e);
                        }
                    });
                } catch (e) {
                    engines.roundMonitor.event(round, 'ERROR', String(e));
                    engines.roundMonitor.outcome(round, 'Error');
                    engines.lifecycle.finish();
                    engines.lifecycle.fail(e);
                }
            });
        } catch (e) {
            engines.roundMonitor.event(round, 'ERROR', String(e));
            engines.roundMonitor.outcome(round, 'Error');
            engines.lifecycle.finish();
            engines.lifecycle.fail(e);
        }
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        errorText: errorText,
        execute: execute,
        validResult: validResult
    });
}
