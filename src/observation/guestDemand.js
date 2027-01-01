/*
 * Autonomous Park AI v0.22.0 – observation/guestDemand
 * Owns guest demand responsibilities.
 * Explicit dependencies: parkState, pricing
 * Private variables and functions remain in this motor closure.
 */
function createGuestDemandMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    var guestSample;
    var guestCursor;

    function sampleGuests(force){
        var now = date.ticksElapsed;
        if (!force && guestSample && now >= guestSample.tick && now - guestSample.tick < 128)return guestSample;
        var o = {tick:now, n:0, low:0, unserved:0, bad:{}, good:{}, shopBad:{}, cashLow:[], happy:0, spots:[], intensities:[]};
        try{
            var gs = map.getAllEntities('guest'), n = Math.min(96, gs.length), cut = Number.isFinite(park.guestInitialCash) ? Math.max(20, Math.min(50, Math.round(park.guestInitialCash * .12))):30;
            for (var i = 0; i < n; i++){
                var g = gs[(guestCursor + i) % gs.length];
                if (!g || g.isInPark === false || !Number.isFinite(g.cash))continue;
                o.n++;
                if (Number.isFinite(g.maxIntensity) && g.maxIntensity >= 0 && g.maxIntensity <= 15)o.intensities.push(g.maxIntensity);
                o.happy += Number.isFinite(g.happiness) ? g.happiness:160;
                var low = g.cash <= cut, thoughts = g.thoughts || [], seen = {};
                for (var j = 0; j < Math.min(5, thoughts.length); j++){
                    var t = thoughts[j];
                    if (!t || t.freshness > 2 || t.freshness === 0 || seen[t.type + ':' + t.item])continue;
                    seen[t.type + ':' + t.item] = true;
                    if (['spent_money', 'running_out', 'cant_afford_ride', 'cant_afford_item'].indexOf(t.type) >= 0)low = true;
                    var target = t.type === 'bad_value' ? o.bad:t.type === 'good_value' ? o.good:typeof t.type === 'string' && /_much$/.test(t.type) ? o.shopBad:null;
                    if (target && Number.isInteger(t.item) && t.item >= 0)target[t.item] = (target[t.item] || 0) + 1;
                }
                if (low){
                    o.low++;
                    if (Number.isFinite(g.x) && Number.isFinite(g.y) && g.x >= 0 && g.y >= 0)o.cashLow.push({x:g.x / 32, y:g.y / 32});
                }
            }
            guestCursor = gs.length ? (guestCursor + n) % gs.length:0;
        }catch (e){
            console.log('[Park AI] Guest finance sample unavailable: ' + String(e));
        }
        guestSample = o;
        return o;
    }

    function rideLocation(r){
        try{
            var st = (r.stations || []).filter(function(x){
                return x.start && Number.isFinite(x.start.x) && Number.isFinite(x.start.y) && x.start.x >= 0 && x.start.y >= 0;
            })[0];
            return st ? {x:st.start.x / 32, y:st.start.y / 32}:null;
        }catch (e){
            return null;
        }
    }

    function atmDemand(s){
        var o = {target:0, urgent:false, count:0, open:0, lowRatio:0, spots:[], reason:'disabled'};
        if (!state.atm || s.noMoney || !s.open || s.guests <= 0)return o;
        var machines = map.rides.filter(function(r){
            return r.type === 45;
        }), positions = machines.filter(function(r){
            return r.status === 'open';
        }).map(rideLocation).filter(Boolean);
        var open = machines.filter(function(r){
            return r.status === 'open';
        }).length, g = sampleGuests(), ratio = g.n ? g.low / g.n:0, paid = engines.pricing.rideTicketsAllowed() && map.rides.some(function(r){
            return r.classification === 'ride' && r.status === 'open' && r.price && r.price[0] > 0;
        });
        o.count = machines.length;
        o.open = open;
        o.lowRatio = ratio;
        o.target = s.guests >= 100 ? Math.max(1, Math.ceil(s.guests / [450, 325, 225][state.profile])):0;
        if (paid && s.guests >= 50)o.target = Math.max(o.target, 1);
        // Where locations are unknown, only use park-wide demand; do not assume there are no machines nearby.
        if (g.cashLow.length && (open === 0 || positions.length === open))o.spots = g.cashLow.filter(function(p){
            return !positions.some(function(q){
                return Math.abs(p.x - q.x) + Math.abs(p.y - q.y) <= 20;
            });
        });
        if (g.n >= 5 && ratio >= .15){
            o.target = Math.max(o.target, 1);
            if (o.spots.length >= 3 && g.n && o.spots.length / g.n >= .12)o.target = Math.max(o.target, machines.length + Math.max(1,Math.ceil(o.spots.length/g.n*s.guests/200)));
        }
        o.urgent = o.count < o.target && (open === 0 && (paid || ratio >= .15) || ratio >= .25 && o.spots.length >= 3);
        o.reason = o.count + '/' + o.target + ' cash machines | ' + o.open + ' open | ' + Math.round(ratio * 100) + '% sampled low cash | ' + o.spots.length + ' distant/unserved';
        return o;
    }

    registerInitializer(83, function () {
        guestSample = null;
    });

    registerInitializer(84, function () {
        guestCursor = 0;
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        atmDemand: atmDemand,
        rideLocation: rideLocation,
        get guestCursor() { return guestCursor; },
        set guestCursor(value) { guestCursor = value; },
        get guestSample() { return guestSample; },
        set guestSample(value) { guestSample = value; },
        sampleGuests: sampleGuests
    });
}
