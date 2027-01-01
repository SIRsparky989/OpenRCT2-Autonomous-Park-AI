/*
 * Autonomous Park AI v0.22.0 – observation/parkAnalysis
 * Owns park analysis responsibilities.
 * Explicit dependencies: none
 * Private variables and functions remain in this motor closure.
 */
function createParkAnalysisMotor(engines, registerInitializer) {
    "use strict";

    // Park Analysis Engine: read only.
    function analyse() {
        var counts = { handyman: 0, mechanic: 0, security: 0, entertainer: 0 };
        var staff = map.getAllEntities('staff'), rides = map.rides, i, r, open = 0, actual = 0, shops = 0;
        for (i = 0; i < staff.length; i++) {
            if (Object.prototype.hasOwnProperty.call(counts, staff[i].staffType)) counts[staff[i].staffType]++;
        }
        for (i = 0; i < rides.length; i++) {
            r = rides[i];
            if (r.classification === 'ride') {
                actual++;
                if (r.status === 'open') open++;
            }
            else if (r.classification === 'stall' || r.classification === 'facility') shops++;
        }
        return { guests: park.guests, rating: park.rating, cash: park.cash, loan: park.bankLoan,
            maxLoan: park.maxBankLoan, noMoney: park.getFlag('noMoney'), open: park.getFlag('open'), rides: actual, openRides: open,
            shops: shops, staff: counts, litter: map.getAllEntities('litter').length, month: date.monthsElapsed };
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        analyse: analyse
    });
}
