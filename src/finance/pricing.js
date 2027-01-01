/*
 * Autonomous Park AI v0.22.0 – finance/pricing
 * Owns pricing responsibilities.
 * Explicit dependencies: actionGateway, assetOwnership, config, guestDemand, lifecycle, loanRepayment, moduleSettings, parkState, rideQuality, roundMonitor, scenario
 * Private variables and functions remain in this motor closure.
 */
function createPricingMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    var SHOP_PRICE;
    var priceCursor;
    var priceHistory;

    function weatherNow(){
        try{
            var c = typeof climate !== 'undefined' && climate.current;
            if (c)return {rain:['rain', 'heavyRain', 'thunder', 'snow', 'heavySnow', 'blizzard'].indexOf(c.weather) >= 0, temp:Number.isFinite(c.temperature) ? c.temperature:16};
        }catch (e){
        }
        return {rain:false, temp:16};
    }

    function rideTicketsAllowed(){
        return !!(park.getFlag('freeParkEntry') || park.getFlag('unlockAllPrices'));
    }

    function entryAllowed(){
        return !!(!park.getFlag('freeParkEntry') || park.getFlag('unlockAllPrices'));
    }

    // Native v0.5.8 kRideMaxPrice = 20.00; never ask native actions to exceed it.
    function priceBound(a){
        return Math.min(200, Math.max(0, Math.floor(a)));
    }

    function priceIdentity(r){
        return r.id + ':' + r.type + ':' + r.buildDate + ':' + r.name;
    }

    function priceDesired(r, slot, s, feedback, w){
        if (!r || r.status !== 'open' || s.noMoney || !Array.isArray(r.price) || !Number.isSafeInteger(r.price[slot]) || r.price[slot] < 0)return null;
        var p = state.profile, primary = slot === 0, flags = Number.isInteger(r.flags) ? r.flags:0, price, why;
        if (r.classification === 'ride' && primary){
            if (!state.ridePrices || !rideTicketsAllowed() || !Number.isSafeInteger(r.value) || r.value <= 0 || r.value > 100000 || !engines.rideQuality.rating(r) || (flags & ((1 << 6) | (1 << 7) | (1 << 10))))return null;
            var val = r.value;
            if (entryAllowed() && park.entranceFee > 0)val = Math.floor(val / 4);
            var f = [.48, 1.05, 1.62][p], pop = r.popularity, complaints = feedback.bad[r.id] || 0, good = feedback.good[r.id] || 0;
            var wait = (r.stations || []).reduce(function(m, x){
                return Math.max(m, x.queueTime || 0);
            }, 0);
            if (Number.isFinite(pop) && pop >= 80 && wait >= 5)f += [.07, .15, .22][p];
            // Low popularity alone is not evidence that price is the cause. Respond to measured price complaints.
            if (complaints >= 2)f *= .70; else if (Number.isFinite(pop) && pop <= 35 && wait < 3 && !w.rain && feedback.n >= 5 && feedback.low / feedback.n < .20 && (!Number.isFinite(r.downtime) || r.downtime < 20))f *= .85; else if (good >= 2 && wait >= 5)f += .08;
            if (engines.scenario.ratingRisk())f = Math.min(f, .65);
            var advice=engines.gameMechanics.priceAdvice(r,feedback,val,wait);
            price = priceBound(Math.min(val * 1.95, val * f*advice.factor));
            why = 'ride value ' + engines.config.money(val) + ' | popularity ' + (Number.isFinite(pop) ? pop:'n/a') + ' | queue ' + wait + 'm | value complaints ' + complaints + advice.reason;
        }else{
            if (!state.shopPrices || r.type === 45 || r.type === 48 || r.classification === 'ride' && primary)return null;
            if (r.type === 36){
                if (!primary)return null;
                price = engines.scenario.ratingRisk() || (feedback.shopBad[r.id]||0)>0 ? 0:priceBound(Math.min([0,2,4][p]+Math.max(0,(r.popularity||0)-70)/15,Math.max(0,(park.guestInitialCash||0)*.012)));
                why = 'toilet fee';
            }
            else {
                var obj = r.object, id = obj ? (primary ? obj.shopItem:obj.shopItemSecondary):255;
                if (r.classification === 'ride' && !primary && (id === 255 || id === undefined)){
                    if (!(flags & (1 << 5)))return null;
                    id = 3;
                }
                if (!SHOP_PRICE[id])return null;
                var a = SHOP_PRICE[id], hot = w.temp >= 24, cold = w.temp <= 12, base = a[hot ? 2:cold ? 3:1];
                var complaints = feedback.shopBad[r.id] || 0;
                if (id === 4 && w.rain){
                    // Weather demand can justify a normal margin, not draining peep cash.
                    price = priceBound(Math.max(a[0]+1, a[1]*[1,1.15,1.30][p]*(complaints>0?.85:1)));
                    why = 'fair precipitation umbrella price';
                }
                else {
                    price = priceBound(Math.max(a[0] + 1, base * (engines.scenario.ratingRisk() ? .85:[.85, 1.05, 1.30][p]) * (complaints >= 2 ? .82:1)));
                    why = 'shop item ' + id + ' | ' + w.temp + ' C | price complaints ' + complaints;
                }
            }
        }
        if(engines.throughputAnalysis.advice(r,slot,feedback)){
            price=priceBound(Math.min(price,r.price[slot]*.94));why+=' | measured throughput decline + price complaints';
        }
        if (price === r.price[slot])return null;
        var identity = priceIdentity(r), key = r.id + ':' + slot, prev = priceHistory[key];
        // At most one normal reprice per in-game day, but weather changes are handled promptly.
        var day = date.monthsElapsed + ':' + (Number.isInteger(date.day) ? date.day:Math.floor(date.ticksElapsed / 512));
        var weatherKey = (w.rain ? 'wet':'dry') + ':' + (w.temp >= 24 ? 'hot':w.temp <= 12 ? 'cold':'normal');
        if (prev && prev.identity === identity && prev.day === day && prev.weather === weatherKey && prev.profile === p)return null;
        return {pricing:true, action:'ridesetprice', args:{ride:r.id, price:price, isPrimaryPrice:primary}, label:'Price ' + r.name + ' ' + (primary ? 'primary':'secondary') + ': ' + engines.config.money(r.price[slot]) + ' -> ' + engines.config.money(price), reason:why, identity:identity, old:r.price[slot], key:key, day:day, weather:weatherKey, profile:p};
    }

    function entrancePrice(s){
        if (!state.entryPrices || s.noMoney || !entryAllowed() || !Number.isSafeInteger(park.entranceFee) || !Number.isSafeInteger(park.guestInitialCash) || !Number.isSafeInteger(park.totalRideValueForMoney) || park.guestInitialCash < 0)return null;
        var old = park.entranceFee, ratio = engines.scenario.ratingRisk() ? .30:[.40, .55, .72][state.profile], value = Math.max(0, park.totalRideValueForMoney), target = Math.floor(Math.min(park.guestInitialCash * ratio, value * [.65, .85, .98][state.profile], 9990));
        var advice=engines.gameMechanics.entryAdvice(s,target);target=advice.target;
        if (target === old)return null;
        return {pricing:true, action:'parksetentrancefee', args:{value:target}, label:'Park entry: ' + engines.config.money(old) + ' -> ' + engines.config.money(target), reason:'park ride value ' + engines.config.money(value) + ' | initial guest cash ' + engines.config.money(park.guestInitialCash)+advice.reason, old:old};
    }

    function pricePlan(s){
        if (!engines.moduleSettings.pricingEnabled() || s.noMoney)return null;
        var feedback = engines.guestDemand.sampleGuests(), w = weatherNow(), rides = map.rides, n = rides.length * 2;
        // A rotating bounded pass: each slot is visited, including the entrance fee.
        for (var i = 0; i < Math.min(24, n + 1); i++){
            var ix = priceCursor % (n + 1);
            priceCursor = (ix + 1) % (n + 1);
            var q = ix === n ? entrancePrice(s):priceDesired(rides[Math.floor(ix / 2)], ix % 2, s, feedback, w);
            if (q){
                var retry = priceHistory['retry:' + (q.key || 'entry')];
                if (retry > date.ticksElapsed)continue;
                state.trace.push('Pricing: ' + q.reason);
                return q;
            }
        }
        return null;
    }

    function runPriceAction(plan){
        var round = engines.roundMonitor.latestRound(), epoch = state.epoch, generation = state.generation;
        state.busy = true;
        engines.roundMonitor.outcome(round, 'Pricing');
        engines.roundMonitor.event(round, 'PRICE', plan.label + ' | ' + plan.reason);
        function active(){
            return generation === state.generation && epoch === state.epoch && state.running && engines.lifecycle.supported() && !context.paused && !state.dry;
        }
        function done(ok, why){
            if (generation !== state.generation)return;
            if (!ok)priceHistory['retry:' + (plan.key || 'entry')] = date.ticksElapsed + 256;
            engines.roundMonitor.event(round, ok ? 'PRICE VERIFIED':'PRICE DEFERRED', why);
            engines.roundMonitor.outcome(round, ok ? 'Completed':'Price deferred');
            state.decision = why;
            engines.lifecycle.finish();
        }
        function current(){
            if (!active())return null;
            var s = engines.loanRepayment.financeSnapshot();
            if (plan.action === 'parksetentrancefee')return entrancePrice(s);
            var r = engines.assetOwnership.findRide(plan.args.ride);
            if (!r || priceIdentity(r) !== plan.identity)return null;
            return priceDesired(r, plan.args.isPrimaryPrice ? 0:1, s, engines.guestDemand.sampleGuests(), weatherNow());
        }
        try{
            context.queryAction(plan.action, plan.args, function(q){
                try{
                    if (!active()){
                        if (generation === state.generation)done(false, 'Price query interrupted');
                        return;
                    }
                    var c = current();
                    if (!engines.actionGateway.validResult(q) || !c || c.old !== plan.old || JSON.stringify(c.args) !== JSON.stringify(plan.args)){
                        done(false, 'Price quote rejected or changed: ' + plan.label);
                        return;
                    }
                    engines.roundMonitor.event(round, 'QUERY OK', plan.action);
                    context.executeAction(plan.action, plan.args, function(r){
                        try{
                            if (generation !== state.generation)return;
                            var live = plan.action === 'parksetentrancefee' ? park.entranceFee:(engines.assetOwnership.findRide(plan.args.ride) || {}).price;
                            var actual = Array.isArray(live) ? live[plan.args.isPrimaryPrice ? 0:1]:live;
                            if (!engines.actionGateway.validResult(r) || actual !== (plan.action === 'parksetentrancefee' ? plan.args.value:plan.args.price)){
                                done(false, 'Native price not verified: ' + plan.label);
                                return;
                            }
                            if (plan.key)priceHistory[plan.key] = {identity:plan.identity, day:plan.day, weather:plan.weather, profile:plan.profile};
                            state.actions++;
                            done(true, plan.label);
                        }catch (e){
                            done(false, String(e));
                        }
                    });
                }catch (e){
                    done(false, String(e));
                }
            });
        }catch (e){
            done(false, String(e));
        }
    }

    // Pricing uses the game's own calculated value and normal native action limits.
    // Product prices use small numeric reference values (cost / ordinary / warm / cold), not copied plugin code.
    // IDs match the documented native ShopItem enum; 255/unknown/non-sellable items stay untouched.
    registerInitializer(80, function () {
        SHOP_PRICE = {
                0:[3,14,14,14],1:[15,30,30,30],2:[1,7,7,8],3:[2,30,30,30],4:[20,35,25,50],
                5:[3,12,20,10],6:[5,19,19,22],7:[4,16,16,18],8:[4,10,15,6],9:[3,9,9,6],
                13:[6,21,21,25],15:[5,13,13,11],16:[5,17,17,20],17:[11,22,20,18],18:[9,27,32,24],
                19:[4,10,10,10],20:[20,37,37,37],21:[4,8,7,10],22:[3,11,15,20],24:[5,19,19,22],
                25:[4,11,21,10],32:[2,30,30,30],33:[2,30,30,30],34:[2,30,30,30],35:[5,11,11,11],
                36:[4,13,13,20],37:[3,10,20,10],38:[5,13,11,14],39:[8,15,20,12],40:[7,17,17,20],
                41:[6,17,17,20],42:[4,13,13,15],43:[5,14,14,16],44:[4,11,19,11],45:[4,10,14,10],
                46:[3,11,14,11],47:[5,19,19,17],48:[4,8,8,8],52:[5,16,16,20]
            };
    });

    registerInitializer(81, function () {
        priceCursor = 0;
    });

    registerInitializer(82, function () {
        priceHistory = {};
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        entryAllowed: entryAllowed,
        get priceCursor() { return priceCursor; },
        set priceCursor(value) { priceCursor = value; },
        get priceHistory() { return priceHistory; },
        set priceHistory(value) { priceHistory = value; },
        pricePlan: pricePlan,
        rideTicketsAllowed: rideTicketsAllowed,
        runPriceAction: runPriceAction
    });
}
