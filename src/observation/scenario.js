/*
 * Autonomous Park AI v0.22.0 – observation/scenario
 * Owns scenario responsibilities.
 * Explicit dependencies: config, guestDemand, inventory, parkState, rideQuality
 * Private variables and functions remain in this motor closure.
 */
function createScenarioMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state, valueSamples=[], valueEpoch=null, lastMission=null;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    // Native scenario objectives and guest preferences are read-only inputs.
    // These rules never alter the objective, park flags, guest preferences or win state.
    function gameMonth(){
        var fraction = Number.isFinite(date.monthProgress) ? Math.max(0, Math.min(.99999, date.monthProgress / 65536)):0;
        return date.monthsElapsed + fraction;
    }

    function gameWeek(){
        return Math.floor(gameMonth() * 4);
    }

    function scenarioObjective(){
        if (!state.scenarioAware || typeof scenario === 'undefined')return {type:'none', status:'unknown', ratingFloor:0};
        try{
            var o = scenario.objective || {}, status = scenario.status || 'inProgress';
            var type = status === 'inProgress' ? o.type:'none', ratingFloor = type === 'guestsAndRating' ? 700:type === 'guestsBy' ? 600:0;
            return {type:type || 'none', originalType:o.type || 'none', status:status, ratingFloor:ratingFloor, warningDays:Number.isFinite(scenario.parkRatingWarningDays) ? scenario.parkRatingWarningDays:0, guests:Math.max(0, o.guests || 0), year:o.year || 0, value:o.parkValue || 0, income:o.monthlyIncome || 0, length:o.length || 0, excitement:o.excitement || 0};
        }catch (e){
            return {type:'none', status:'unknown', ratingFloor:0};
        }
    }

    function guestPreference(){
        if (!state.scenarioAware)return {gentle:false, intense:false, limit:900};
        var gentle = !!park.getFlag('preferLessIntenseRides'), intense = !!park.getFlag('preferMoreIntenseRides'), limit = 350;
        if (!gentle && !intense)return {gentle:false, intense:false, limit:900};
        var sample = engines.guestDemand.sampleGuests(), maxima = sample.intensities || [];
        if (gentle && maxima.length >= 8){
            if (!Number.isFinite(sample.intensityMedian)){
                var sorted = maxima.slice().sort(function(a, b){
                    return a - b;
                });
                sample.intensityMedian = sorted[Math.floor((sorted.length - 1) * .5)];
            }
            limit = Math.max(150, Math.min(600, sample.intensityMedian * 100));
        }
        return {gentle:gentle, intense:!gentle && intense, limit:gentle ? limit:900};
    }

    function ratingRisk(o){
        o = o || scenarioObjective();
        var r = park.rating;
        if (!o.ratingFloor || !Number.isFinite(r))return 0;
        // The permanent rating objective is a native 29-day failure condition.
        // The timed visitor objective checks the rating at the deadline instead.
        if (o.type === 'guestsAndRating')return r < 700 || o.warningDays > 0 ? 2:r < 770 ? 1:0;
        if (o.type === 'guestsBy' && o.year > 0){
            var remaining = o.year * 8 - gameMonth();
            if (remaining <= 4)return r < 600 ? 2:r < 670 ? 1:0;
            if (remaining <= 8)return r < 500 ? 2:r < 600 ? 1:0;
            // Do not mistake the opening phase of a small park for a crisis.
            if (park.guests >= 100)return r < 350 ? 2:r < 450 ? 1:0;
        }
        return 0;
    }

    function observeGrowth(){
        var identity=state.generation+':'+state.epoch, nowValue=gameMonth(), current=park.value;
        if(valueEpoch!==identity||valueSamples.length&&nowValue<valueSamples[valueSamples.length-1].m){valueSamples=[];valueEpoch=identity;}
        var prior=valueSamples[valueSamples.length-1];
        if(Number.isFinite(current)&&(!prior||nowValue-prior.m>=.125)){
            valueSamples.push({m:nowValue,v:current});
            while(valueSamples.length>24||valueSamples.length>2&&nowValue-valueSamples[0].m>3)valueSamples.shift();
        }
        if (!Number.isFinite(park.totalAdmissions) || !Number.isFinite(park.guests))return;
        var now = gameMonth(), samples = state.growthSamples, last = samples[samples.length - 1];
        if (last && (now < last.m || park.totalAdmissions < last.admissions)){
            state.growthSamples = [];
            samples = state.growthSamples;
            last = null;
        }
        if (!last || now - last.m >= .125){
            samples.push({m:now, guests:park.guests, admissions:park.totalAdmissions});
            while (samples.length > 12 || samples.length > 2 && now - samples[0].m > 2)samples.shift();
        }
    }

    function growthRates(){
        var samples = state.growthSamples || [], a = samples[0], b = samples[samples.length - 1];
        if (!a || !b || b.m - a.m < .125)return null;
        var dt = b.m - a.m, admissions = Math.max(0, b.admissions - a.admissions), net = b.guests - a.guests;
        return {net:net / dt, arrivals:admissions / dt, departures:Math.max(0, admissions - net) / dt};
    }

    // Rolling trend warning for a timed guest objective that is already reached.
    // The full count remains native; the warning is a bounded two-month forecast,
    // not a second guest quota nor a guarantee of future departures.
    function guestForecastRisk(o,rate,remaining){
        if(o.type!=='guestsBy'||!rate||!Number.isFinite(rate.net)||rate.net>=0||
            !Number.isFinite(remaining)||remaining<=0||park.guests<o.guests)return false;
        return park.guests+rate.net*Math.min(remaining,2)<o.guests;
    }

    function objectiveCoaster(o){
        return o.type === '10Rollercoasters' || o.type === '10RollercoastersLength';
    }

    function objectiveRideKey(r){
        try{
            var o = r.object;
            return o && Number.isInteger(o.index) ? 'obj:' + o.index:'type:' + r.type;
        }catch (e){
            return 'type:' + r.type;
        }
    }

    function objectiveQualified(r, o){
        var k = engines.inventory.catalogKind(r.type), rv = engines.rideQuality.rating(r);
        if (!objectiveCoaster(o) || !k || k.cat !== 'rollercoaster' || r.status !== 'open' || !rv || rv[0] < Math.max(o.excitement||0,o.type === '10RollercoastersLength' ? 700:600))return false;
        // Some scripting builds do not expose the native total ride length.
        // Never falsely count a short coaster as meeting a length objective.
        if (o.type === '10RollercoastersLength'){
            var len = typeof r.totalLength === 'number' ? r.totalLength:r.length;
            return typeof len === 'number' && len >= o.length;
        }
        return true;
    }

    function qualifyingObjects(o){
        var seen = {};
        map.rides.forEach(function(r){
            if (objectiveQualified(r, o))seen[objectiveRideKey(r)] = true;
        });
        return seen;
    }

    function scenarioCoasterCount(o){return Object.keys(qualifyingObjects(o)).length;}

    function objectiveMonthly(o){
        try{
            var cats = o.type === 'monthlyRideIncome' ? ['park_ride_tickets']:['shop_sales', 'shop_stock', 'food_drink_sales', 'food_drink_stock'];
            var sum = 0;
            for (var i = 0; i < cats.length; i++){
                var line = park.getMonthlyExpenditure(cats[i]);
                if (date.monthsElapsed < 1 || !line || !Number.isFinite(line[1]))return null;
                sum += line[1];
            }
            return sum;
        }catch (e){
            return null;
        }
    }

    function scenarioStrategy(s){
        var o = scenarioObjective(), risk = ratingRisk(o), pref = guestPreference(), guestGoal = o.type === 'guestsBy' || o.type === 'guestsAndRating', remaining = o.type === 'guestsBy' ? Math.max(.125, o.year * 8 - gameMonth()):null, gap = guestGoal ? Math.max(0, o.guests - park.guests):0, rate = growthRates(), needed = remaining !== null ? gap / remaining:null;
        var valueGoal=(o.type==='parkValueBy'||o.type==='repayLoanAndParkValue')&&Number.isFinite(park.value)&&o.value>0,
            valueRemaining=valueGoal&&o.type==='parkValueBy'&&o.year>0?Math.max(.125,o.year*8-gameMonth()):null,
            samples=valueEpoch===state.generation+':'+state.epoch?valueSamples:[], a=samples[0], b=samples[samples.length-1],
            valueRate=a&&b&&b.m-a.m>=.125?(b.v-a.v)/(b.m-a.m):null,
            // Observed deterioration, not construction expenditure, is a value forecast.
            // Two percent headroom is a forecast uncertainty allowance, never a build quota.
            ageRisk=valueGoal&&valueRemaining!==null?engines.gameMechanics.futureLoss(valueRemaining):{loss:0,known:0,unknown:0},
            valueBuffer=valueRemaining===null?0:o.value*.02+Math.max(ageRisk.loss,Math.max(0,-(valueRate||0))*Math.min(valueRemaining,2)),
            valueTarget=valueGoal?o.value+valueBuffer:0,
            valueGap=valueGoal?Math.max(0,valueTarget-park.value):0,
            valueProjected=valueGoal?Math.min(park.value+(valueRate===null?0:valueRate)*Math.min(valueRemaining===null?1:valueRemaining,2),ageRisk.loss>0?park.value-ageRisk.loss:Infinity):0,
            valueUrgent=valueGoal&&(park.value<o.value||valueGap>0||valueProjected<o.value),
            valuePressure=valueUrgent?Math.min(3, valueGap/Math.max(1,o.value)*3+1/Math.sqrt(Math.max(.125,valueRemaining===null?1:valueRemaining))):0,
            cap=state.scenarioAware&&guestGoal&&gap>0?engines.gameMechanics.capacity():null,
            capUrgent=!!(cap&&cap.source==='native'&&cap.cap>0&&gap>0&&o.guests>cap.cap&&cap.pressure>0),
            income=(o.type==='monthlyRideIncome'||o.type==='monthlyFoodIncome')?objectiveMonthly(o):null, incomeUrgent=income!==null&&income<o.income,
            guestAtRisk=guestForecastRisk(o,rate,remaining),
            projectedGuests=guestGoal&&rate&&remaining!==null?Math.max(0,park.guests+rate.net*Math.min(remaining,2)):null,
            coasterGoal=objectiveCoaster(o),qualified=coasterGoal?qualifyingObjects(o):{},
            coasterCount=Object.keys(qualified).length,coasterGap=coasterGoal?Math.max(0,10-coasterCount):0,
            urgent=guestAtRisk||guestGoal && gap > 0 && (remaining !== null && (!rate || rate.net < needed * 1.1) || o.type === 'guestsAndRating' && (!rate || rate.net <= 0));
        var result={o:o, risk:risk, pref:pref, guestGoal:guestGoal, gap:gap, remaining:remaining, needed:needed, rate:rate, urgent:urgent,
            valueGoal:valueGoal,valueRemaining:valueRemaining,valueRate:valueRate,valueGap:valueGap,valueTarget:valueTarget,valueProjected:valueProjected,valueUrgent:valueUrgent,valuePressure:valuePressure,ageRisk:ageRisk,capacityUrgent:capUrgent,
            income:income,incomeGap:income===null?null:Math.max(0,o.income-income),incomeUrgent:incomeUrgent,
            investmentUrgent:valueUrgent||o.type==='monthlyRideIncome'&&incomeUrgent||coasterGap>0,
            coasterGoal:coasterGoal,coasterCount:coasterCount,coasterGap:coasterGap,qualified:qualified,
            guestAtRisk:guestAtRisk,projectedGuests:projectedGuests,
            valueNeededPerMonth:valueRemaining!==null?valueGap/valueRemaining:null};
        // Display-only snapshot; planning always re-evaluates the native state.
        lastMission={generation:state.generation,epoch:state.epoch,tick:date.ticksElapsed,c:result};
        return result;
    }

    function scenarioGrowthNeeded(s){
        var c = scenarioStrategy(s);
        return !!(c.risk!==2&&(c.investmentUrgent||c.capacityUrgent||c.guestGoal && (c.gap > 0 || c.guestAtRisk) && (c.urgent || s && s.rides < 8 || state.noSiteRounds >= 2)));
    }

    // Target-specific research preference. Only score actually available
    // pending objects, and never replace the existing category mask or basics.
    function researchContribution(item,c){
        if(!state.scenarioAware||!item||item.type!=='ride'||!c)return 0;
        var k=engines.inventory.catalogKind(item.rideType);
        if(!k)return 0;
        if(c.coasterGap>0&&k.cat==='rollercoaster')return c.qualified['obj:'+item.object]?0:25;
        if(c.incomeUrgent&&c.o.type==='monthlyFoodIncome'&&(k.type===28||k.type===30))return 25;
        return 0;
    }

    // The monitor uses a recent strategy snapshot, never re-running a site
    // search. A stopped/observing park gets at most one read-only refresh
    // per 128 ticks when the user has an objective window open.
    function missionStatus(compact){
        if(!state.scenarioAware)return 'Goal: scenario awareness off';
        var o=scenarioObjective(),m=lastMission,t=date.ticksElapsed;
        if(o.status==='completed')return 'Goal: completed | free growth';
        if(o.status==='failed')return 'Goal: FAILED';
        if(o.type==='none')return 'Goal: no supported objective';
        var matching=m&&m.generation===state.generation&&m.epoch===state.epoch&&t>=m.tick&&
            m.c.o.type===o.type&&m.c.o.year===o.year&&m.c.o.value===o.value&&m.c.o.guests===o.guests&&
            m.c.o.excitement===o.excitement&&m.c.o.length===o.length&&m.c.o.income===o.income;
        if(!matching&&state.busy){
            // Do not start a parallel scan inside the GUI's refresh callback.
            // Live counters are cheap; the planner will supply the forecast.
            if(o.type==='parkValueBy'||o.type==='repayLoanAndParkValue')return 'Goal: value '+engines.config.money(park.value)+'/'+engines.config.money(o.value)+' | analysis pending';
            if(o.type==='guestsBy'||o.type==='guestsAndRating')return 'Goal: guests '+park.guests+'/'+o.guests+' | rating '+park.rating+'/'+o.ratingFloor;
            return 'Goal: '+o.type+' | analysis pending';
        }
        if(!matching||!state.busy&&t-m.tick>=128){
            scenarioStrategy(state.snapshot);m=lastMission;
        }
        var c=m.c,money=engines.config.money,txt;
        if(c.valueGoal){
            txt='Goal: value '+money(park.value)+' / '+money(o.value)+' | '+(c.valueUrgent?'INVESTMENT NEEDED':'value protected');
            txt+=' | buffer target '+money(Math.ceil(c.valueTarget))+' | est. forecast '+money(Math.round(c.valueProjected));
            if(c.valueRemaining!==null)txt+=' | '+Math.max(0,o.year*8-gameMonth()).toFixed(1)+' months left | need '+money(Math.ceil(c.valueNeededPerMonth))+'/month';
            if(c.valueRate!==null)txt+=' | trend '+money(Math.round(c.valueRate))+'/month';
            if(o.type==='repayLoanAndParkValue')txt+=' | loan '+money(park.bankLoan);
        }else if(c.guestGoal){
            txt='Goal: guests '+park.guests+'/'+o.guests+' | rating '+park.rating+'/'+o.ratingFloor;
            if(c.remaining!==null)txt+=' | '+Math.max(0,o.year*8-gameMonth()).toFixed(1)+' months left | need +'+Math.ceil(c.needed)+'/month';
            if(c.projectedGuests!==null)txt+=' | near-term forecast '+Math.round(c.projectedGuests);
            if(c.guestAtRisk)txt+=' | RETENTION RISK';
            if(c.risk===2)txt+=' | RATING PROTECTION';
        }else if(c.coasterGoal){
            txt='Goal: '+c.coasterCount+'/10 qualifying distinct coasters | '+c.coasterGap+' remaining | E >= '+(Math.max(o.excitement||0,o.type==='10RollercoastersLength'?700:600)/100).toFixed(2);
            if(o.type==='10RollercoastersLength')txt+=' | min length '+o.length+' (native length required)';
        }else if(o.type==='monthlyFoodIncome'||o.type==='monthlyRideIncome'){
            txt='Goal: '+o.type+' | last month '+(c.income===null?'unavailable':money(c.income))+'/'+money(o.income);
        }else if(o.type==='finish5Rollercoasters')txt='Goal: finish five original tracks (manual completion only)';
        else txt='Goal: '+o.type+' (no specific automation policy)';
        if(compact){
            if(c.valueGoal){
                txt='Goal: '+money(park.value)+'/'+money(o.value)+' | '+(c.valueUrgent?'INVEST':'protected');
                if(c.valueRemaining!==null)txt+=' | '+Math.max(0,o.year*8-gameMonth()).toFixed(1)+'m | need '+money(Math.ceil(c.valueNeededPerMonth))+'/m';
                else if(o.type==='repayLoanAndParkValue')txt+=' | loan '+money(park.bankLoan);
            }else if(c.guestGoal){
                txt='Goal: '+park.guests+'/'+o.guests+' guests | rating '+park.rating+'/'+o.ratingFloor;
                if(c.remaining!==null)txt+=' | '+Math.max(0,o.year*8-gameMonth()).toFixed(1)+'m';
                if(c.guestAtRisk)txt+=' | retention risk';
            }else if(c.coasterGoal)txt='Goal: '+c.coasterCount+'/10 qualified coasters | '+c.coasterGap+' remaining';
            return txt;
        }
        if(park.getFlag('forbidHighConstruction'))txt+=' | height restricted';
        if(c.pref.gentle)txt+=' | gentle guests';
        if(c.pref.intense)txt+=' | thrill-seeking guests';
        return txt;
    }

    function scenarioText(s){
        var c = scenarioStrategy(s), o = c.o, result = 'Scenario: ' + (o.status === 'completed' ? 'completed | free roam':o.status === 'failed' ? 'FAILED':o.type);
        if (c.guestGoal){
            result += ' | guests ' + park.guests + '/' + o.guests + (c.remaining !== null ? ' | ' + c.remaining.toFixed(1) + ' months left | need +' + Math.ceil(c.needed) + '/month':'');
            if(c.capacityUrgent)result+=' | natural guest capacity needs growth';
            if(c.guestAtRisk)result+=' | RETENTION RISK: estimated near-term guests '+Math.round(c.projectedGuests);
            if (c.rate)result += ' | actual net ' + Math.round(c.rate.net) + '/month; in ' + Math.round(c.rate.arrivals) + ' out ' + Math.round(c.rate.departures);
        }
        if (o.ratingFloor)result += ' | rating ' + park.rating + '/' + o.ratingFloor + (o.type === 'guestsAndRating' ? ' | warnings ' + o.warningDays + '/29 days':'') + (c.risk === 2 ? ' | RATING PROTECTION':c.risk === 1 ? ' | RATING WATCH':o.type === 'guestsBy' && park.rating < o.ratingFloor ? ' | rating monitored for deadline':'');
        if (o.type === 'parkValueBy' || o.type === 'repayLoanAndParkValue')result += ' | value ' + engines.config.money(park.value || 0) + '/' + engines.config.money(o.value) + (o.type === 'repayLoanAndParkValue' ? ' | loan ' + engines.config.money(park.bankLoan):' | ' + Math.max(0, o.year * 8 - gameMonth()).toFixed(1) + ' months left');
        if(c.valueGoal)result += ' | forecast ' + engines.config.money(Math.round(c.valueProjected)) + ' | safe target ' + engines.config.money(Math.ceil(c.valueTarget)) + ' | ' + (c.valueUrgent?'INVESTMENT NEEDED':'value protected');
        if(c.valueGoal&&c.ageRisk.loss>0)result+=' | forecast age loss '+engines.config.money(c.ageRisk.loss)+' (base contribution, estimate)';
        if (objectiveCoaster(o))result += ' | qualifying distinct coasters ' + c.coasterCount + '/10' + (o.type === '10RollercoastersLength' ? ' | min length ' + o.length + '; native length may be unavailable':'');
        if (o.type === 'finish5Rollercoasters')result += ' | complete the five original protected tracks (manual track-completion support not implemented)';
        if (o.type === 'monthlyRideIncome' || o.type === 'monthlyFoodIncome'){
            var inc = c.income;
            result += ' | previous month ' + (inc === null ? 'unavailable':engines.config.money(inc)) + '/' + engines.config.money(o.income);
        }
        if (state.scenarioAware&&park.getFlag('forbidHighConstruction'))result += ' | height restricted';
        if (c.pref.gentle)result += ' | gentle guests | preferred I about ' + (c.pref.limit / 100).toFixed(2);
        if (c.pref.intense)result += ' | thrill-seeking guests';
        return result;
    }

    function scenarioBuildBias(kind){
        var o = scenarioObjective(), risk = ratingRisk(o), pref = guestPreference(), income=(o.type==='monthlyFoodIncome'||o.type==='monthlyRideIncome')?objectiveMonthly(o):null;
        if (pref.gentle)return {gentle:65, water:35, transport:20, shop:45, thrill: - 25, rollercoaster:15}[kind.cat] || 0;
        if (risk === 2)return {gentle:30, water:20, transport:15, shop:45, thrill:0, rollercoaster:5}[kind.cat] || 0;
        if (o.type === 'monthlyFoodIncome' && income !== null && income < o.income)return kind.cat === 'shop' ? 100:0;
        if (objectiveCoaster(o))return kind.cat === 'rollercoaster' ? 100:0;
        if (o.type === 'parkValueBy' || o.type === 'repayLoanAndParkValue'){var c=scenarioStrategy();if(c.valueUrgent)return Math.round(({rollercoaster:65, thrill:48, water:40, gentle:32, transport:22}[kind.cat]||0)*(1+c.valuePressure*.5));}
        if (o.type === 'monthlyRideIncome' && income !== null && income < o.income)return kind.cat === 'shop' ? 0:45;
        if ((o.type === 'guestsBy' || o.type === 'guestsAndRating') && (park.guests < o.guests || guestForecastRisk(o,growthRates(),Math.max(0,o.year*8-gameMonth())))){
            return {gentle:10, water:15, shop:25, thrill:15, rollercoaster:35}[kind.cat] || 0;
        }
        return 0;
    }

    function scenarioBuildPriority(kind, essential){
        var o = scenarioObjective(), pref = guestPreference(), risk = ratingRisk(o), income=o.type==='monthlyFoodIncome'?objectiveMonthly(o):null;
        if (essential)return null;
        // Actual low-intensity guests warrant gentle designs. This does not ban coasters.
        // Rating and visitor count are different objectives: a coaster can improve both.
        if (pref.gentle)return {gentle:3.5, water:3, transport:2, shop:2, thrill:1, rollercoaster:3.2}[kind.cat] || 0;
        if (o.type === 'monthlyFoodIncome' && income !== null && income < o.income && kind.cat === 'shop')return 5;
        if (objectiveCoaster(o) && kind.cat === 'rollercoaster')return 5;
        // Deadline urgency drives advertising, hiring and actual guest services, not an
        // unconditional flat-ride priority. Keep the chosen construction style.
        return null;
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        gameMonth: gameMonth,
        gameWeek: gameWeek,
        guestPreference: guestPreference,
        objectiveCoaster: objectiveCoaster,
        objectiveMonthly: objectiveMonthly,
        objectiveQualified: objectiveQualified,
        objectiveRideKey: objectiveRideKey,
        observeGrowth: observeGrowth,
        ratingRisk: ratingRisk,
        scenarioBuildBias: scenarioBuildBias,
        scenarioBuildPriority: scenarioBuildPriority,
        scenarioGrowthNeeded: scenarioGrowthNeeded,
        missionStatus:missionStatus,
        researchContribution:researchContribution,
        scenarioObjective: scenarioObjective,
        scenarioStrategy: scenarioStrategy,
        scenarioText: scenarioText
    });
}
