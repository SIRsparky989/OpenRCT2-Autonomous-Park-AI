/*
 * Autonomous Park AI v0.22.0 – core/config
 * Owns config responsibilities.
 * Explicit dependencies: 
 * Private variables and functions remain in this motor closure.
 */
function createConfigMotor(engines, registerInitializer) {
    "use strict";

    var VERSION;
    var RULES;
    var FINANCE_CATEGORIES;
    var PROFILES;
    var DIRS;
    var SCAN_BUDGET;

    function money(n) {
        return context.formatString('{CURRENCY2DP}', n);
    }

    registerInitializer(0, function () {
        VERSION = '0.41.2';
    });

    registerInitializer(2, function () {
        RULES = { reserve: 15000, repayment: 10000, maxStaffPerType: 20, loanFloor: 10000, loanStep: 10000, profitGate: 10000, rideTypeCap: 2, duplicateQueueMinutes: 10 };
    });

    registerInitializer(3, function () {
        FINANCE_CATEGORIES = ['ride_construction','ride_runningcosts','land_purchase','landscaping','park_entrance_tickets','park_ride_tickets','shop_sales','shop_stock','food_drink_sales','food_drink_stock','wages','marketing','research','interest'];
    });

    // Money uses OpenRCT2 internal units (10 = one displayed currency unit before conversion).
    registerInitializer(4, function () {
        PROFILES = [
                { name: 'Conservative', ticks: 600, reserve: 30000, cap: 6, share: 0.25, researchMax: 1, thrillBias: -8 },
                { name: 'Balanced', ticks: 240, reserve: 15000, cap: 16, share: 0.45, researchMax: 2, thrillBias: 0 },
                { name: 'Aggressive', ticks: 80, reserve: 7500, cap: 32, share: 0.90, researchMax: 3, thrillBias: 35 }
            ];
    });

    registerInitializer(5, function () {
        DIRS = [[-1,0],[0,1],[1,0],[0,-1]];
    });

    registerInitializer(6, function () {
        SCAN_BUDGET = 1024;
    });

    // Planning-only route allowance; fixed profile values are starting points, not a land/queue quota.
    function accessProfile(index, guests, misses, size) {
        var p = PROFILES[index], scale = Math.sqrt(Math.max(0, guests || 0) / 100);
        var extent = size ? Math.max(size.x || 0, size.y || 0) : 64;
        var cap = Math.max(4, Math.min(96, extent * 2, Math.round(p.cap * (0.75 + scale * 0.22) + Math.max(0, misses || 0) * 3)));
        return {name:p.name, ticks:p.ticks, reserve:p.reserve, cap:cap, share:p.share, researchMax:p.researchMax, thrillBias:p.thrillBias};
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        get DIRS() { return DIRS; },
        get FINANCE_CATEGORIES() { return FINANCE_CATEGORIES; },
        money: money,
        accessProfile: accessProfile,
        get PROFILES() { return PROFILES; },
        get RULES() { return RULES; },
        get SCAN_BUDGET() { return SCAN_BUDGET; },
        get VERSION() { return VERSION; }
    });
}
