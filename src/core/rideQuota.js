/*
 * Autonomous Park AI v0.22.0 – core/rideQuota
 * Owns flexible construction targets and the persisted net-attempt ledger.
 * Explicit dependencies: parkState, parkStorage, reserves, roundMonitor, scenario
 * Private variables and functions remain in this motor closure.
 */
function createRideQuotaMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    // Shared calendar ledger: style changes do not reset attempts.
    function quota(month, profile){
        var span = profile === 2 ? 1:2, start = Math.floor(month / span) * span, target = [1, 2, 6][profile], used = 0;
        for (var m = start; m <= month; m++)used += state.attempts[m] || 0;
        return {used:used, limit:target, target:target, start:start, end:start + span, allowed:true};
    }

    function quotaText(){
        var q = quota(date.monthsElapsed, state.profile);
        return 'Ride builds: ' + q.used + ' | base target ' + q.target + ' / ' + (state.profile === 2 ? 'month':'2 months') + ' (flexible)';
    }

    // Advice only. Geometry, ownership, finance and native action validation stay
    // with their existing motors. The calendar count can never veto a project.
    function constructionAdvice(s, plan){
        var q = quota(s.month, state.profile), c = engines.scenario.scenarioStrategy(s), reasons = [];
        var mechanics=engines.gameMechanics.capacity(),capacity=mechanics.source==='native'&&mechanics.cap>0?mechanics.cap:null;
        var load = capacity === null ? null:s.guests / capacity, observed = 0, queued = 0, closed = 0;
        map.rides.forEach(function(r){
            if (r.classification !== 'ride')return;
            if (r.status !== 'open'){closed++;return;}
            var times = (r.stations || []).filter(function(st){return st && typeof st.queueTime === 'number' && isFinite(st.queueTime);});
            if (!times.length)return;
            observed++;
            if (times.some(function(st){return st.queueTime >= 8;}))queued++;
        });
        var busy = observed ? queued / observed:null;
        var pressure = 0;
        if (!s.rides){pressure += 90;reasons.push('first attraction');}
        else if (s.openRides < 3 && s.openRides === s.rides){pressure += 30;reasons.push('small park');}
        if (c.urgent){pressure += 48;reasons.push('guest objective behind pace');}
        if(c.valueUrgent){pressure+=Math.round(45+35*c.valuePressure);reasons.push('park value / deadline investment');}
        if (load !== null){
            pressure += load >= .85 ? 44:load >= .65 ? 18:load < .45 ? -28:0;
            reasons.push('natural guest cap '+Math.round(load*100)+'%');
            if(c.capacityUrgent){pressure+=Math.round(20*Math.min(2,mechanics.pressure));reasons.push('objective beyond natural guest capacity');}
        }
        if (busy !== null){
            pressure += busy >= .35 ? 38:busy > 0 ? 14:observed >= 3 ? -24:0;
            reasons.push(queued+'/'+observed+' busy ride queues');
        }
        if (c.rate && isFinite(c.rate.net) && c.rate.net > Math.max(20,s.guests*.04)){
            pressure += 18;reasons.push('visitor growth');
        }
        if (closed && closed >= Math.max(1,s.openRides/2)){pressure -= 32;reasons.push('unopened attractions');}
        if (c.risk === 2){pressure -= 45;reasons.push('rating protection');}
        if (!s.noMoney && s.cash < engines.reserves.cashReserve(s) * 1.5){
            pressure -= 32;reasons.push('low cash headroom');
        }
        var kind = plan && (plan.kind || plan.project && plan.project.item && plan.project.item.kind);
        if (kind && engines.scenario.scenarioBuildBias(kind) >= 45 && !c.urgent){
            pressure += 30;reasons.push('scenario attraction objective');
        }
        // The recommendation can climb well beyond the style's baseline, or
        // fall to zero. A bounded pace penalty means no number is a hard ceiling.
        var target = Math.max(0,Math.round(q.target * (1 + pressure / 85)));
        var pace = Math.min(34,Math.max(0,(q.used - target + 1) / Math.max(1,q.target) * 22));
        var merit = 24 + pressure - pace;
        var discretionary = plan && (plan.construction && kind && kind.flat || plan.landPurchase || plan.preparation || plan.expansion && !plan.seedGate);
        if (kind && !kind.flat)discretionary = false;
        var protectedProject = plan && (plan.priority >= 7 || plan.expansionProject || !s.rides || c.investmentUrgent&&(kind&&kind.flat||plan.strategicInvestment));
        var recommend = !discretionary || !!protectedProject || merit >= 0;
        return {recommend:recommend, scoreDelta:discretionary && !protectedProject ? Math.max(-35,Math.min(25,Math.round(merit/3))) : 0,
            target:target, base:q.target, used:q.used, pressure:pressure,
            reason:'Construction target '+q.used+'/'+target+' (base '+q.target+', flexible) | '+(reasons.join(', ') || 'limited demand data')+' | '+(recommend?'eligible':'defer discretionary growth')};
    }

    function consumeAttempt(kind){
        var m = date.monthsElapsed;

        state.attempts[m] = (state.attempts[m] || 0) + 1;
        if (kind && kind.cat !== 'rollercoaster'){
            var other = state.coasterSlots.other;
            other[m] = (other[m] || 0) + 1;
            Object.keys(other).forEach(function(k){
                if ( + k < m - 2)delete other[k];
            });
        }
        Object.keys(state.attempts).forEach(function(k){
            if ( + k < m - 2)delete state.attempts[k];
        });
        engines.parkStorage.persistPark();
        return true;
    }

    // Credit the original construction month, not an unrelated current-month build.
    function refundAttempt(month, round, id, kind){
        if (typeof month !== 'number' || !isFinite(month) || Math.floor(month) !== month || month > date.monthsElapsed || !(state.attempts[month] > 0))return false;
        state.attempts[month]--;
        if (kind && kind.cat !== 'rollercoaster' && state.coasterSlots.other[month] > 0)state.coasterSlots.other[month]--;
        engines.roundMonitor.event(round, 'TARGET', 'AI ride #' + id + ' removed; net construction count credited | ' + quotaText());
        engines.parkStorage.persistPark();
        return true;
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        constructionAdvice: constructionAdvice,
        consumeAttempt: consumeAttempt,
        quota: quota,
        quotaText: quotaText,
        refundAttempt: refundAttempt
    });
}
