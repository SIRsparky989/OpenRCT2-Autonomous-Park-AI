/*
 * Autonomous Park AI v0.22.0 – finance/reserves
 * Owns reserves responsibilities.
 * Explicit dependencies: config, parkState, research, scenario
 * Private variables and functions remain in this motor closure.
 */
function createReservesMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    // Finance: completed native monthly ledger, safe scenario loan actions, project-only credit.
    // OpenRCT2 has 8 game months per year; expenditure entries are signed net cash flows.
    function previousMonthProfit(month){
        if (!Number.isInteger(month) || month < 1 || typeof park.getMonthlyExpenditure !== 'function')return null;
        try{
            var total = 0;
            for (var i = 0; i < engines.config.FINANCE_CATEGORIES.length; i++){
                var line = park.getMonthlyExpenditure(engines.config.FINANCE_CATEGORIES[i]);
                if (!Array.isArray(line) || line.length < 2 || !Number.isSafeInteger(line[1]))return null;
                total += line[1];
            }
            return Number.isSafeInteger(total) ? total:null;
        }catch (e){
            return null;
        }
    }

    function operatingProfit(month){
        if(!Number.isInteger(month)||month<1||typeof park.getMonthlyExpenditure!=='function')return null;
        try{
            var total=0, keys=engines.config.FINANCE_CATEGORIES.filter(function(k){return ['ride_construction','land_purchase','landscaping'].indexOf(k)<0;});
            for(var i=0;i<keys.length;i++){
                var line=park.getMonthlyExpenditure(keys[i]);if(!Array.isArray(line)||!Number.isSafeInteger(line[1]))return null;total+=line[1];
            }
            return total;
        }catch(e){return null;}
    }
    function operatingCosts(month){
        if (!(month > 0) || typeof park.getMonthlyExpenditure !== 'function')return 0;
        var total=0;
        ['ride_runningcosts','shop_stock','food_drink_stock','wages','interest'].forEach(function(k){
            try {var line=park.getMonthlyExpenditure(k); if(Array.isArray(line)&&Number.isFinite(line[1]))total+=Math.max(0,-line[1]);}catch(e){}
        });
        return total;
    }

    function cashReserve(s){
        s=s||{};
        var p=engines.config.PROFILES[state.profile], guests=Number.isFinite(s.guests)?s.guests:(park.guests||0),
            month=Number.isInteger(s.month)?s.month:date.monthsElapsed,
            rides=Number.isFinite(s.rides)?s.rides:map.rides.filter(function(r){return r.classification==='ride';}).length,
            costs=operatingCosts(month), profit=operatingProfit(month);
        // Keep a minimum emergency buffer and a share of recurring operating costs;
        // use a smaller startup buffer, and protect mature or loss-making parks.
        var base=p.reserve * (0.45 + Math.sqrt(Math.max(0,guests)/600)*0.45 + Math.sqrt(Math.max(0,rides)/20)*0.25);
        return Math.ceil(Math.max(p.reserve*0.35,base,costs*[1.6,1.05,0.65][state.profile]) + (profit!==null&&profit<0?-profit*[0.85,0.6,0.35][state.profile]:0));
    }

    function projectShare(s){
        var p=engines.config.PROFILES[state.profile], cash=Math.max(0,s.cash||0), reserve=cashReserve(s);
        var profit=operatingProfit(s.month), headroom=Math.max(0,cash-reserve)/Math.max(1,reserve);
        var growth=engines.scenario.scenarioGrowthNeeded(s)?0.16:0;
        var surplus=Math.min(0.30,Math.log(1+headroom)*0.09);
        var pressure=profit!==null&&profit<0?0.25:0;
        return Math.max(0.10,Math.min(1,p.share*0.75+surplus+growth-pressure));
    }

    function researchReserve(s){
        var f = Math.max(state.autonomous && state.research ? engines.research.fundingChoice(s):0, (park.research && park.research.funding) || 0);
        return engines.research.FUND[f] || 0;
    }

    function financeReserve(s){
        return cashReserve(s) + researchReserve(s);
    }

    // Financed construction retains an adaptive operating reserve, plus R&D.
    function loanProjectReserve(s){
        return Math.max(1,Math.ceil(cashReserve(s)*[0.85,0.7,0.55][state.profile])) + researchReserve(s);
    }

    function projectBudget(s){
        return s.noMoney ? Infinity:Math.max(0,Math.floor((s.cash-financeReserve(s))*projectShare(s)));
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        cashReserve: cashReserve,
        operatingCosts: operatingCosts,
        operatingProfit: operatingProfit,
        projectShare: projectShare,
        financeReserve: financeReserve,
        loanProjectReserve: loanProjectReserve,
        previousMonthProfit: previousMonthProfit,
        projectBudget: projectBudget
    });
}
