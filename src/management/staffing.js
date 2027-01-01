/*
 * Autonomous Park AI v0.22.0 – management/staffing
 * Owns staffing responsibilities.
 * Explicit dependencies: actionGateway, parkState, preventiveMaintenance, reserves, scenario
 * Private variables and functions remain in this motor closure.
 */
function createStaffingMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    // Current-session ownership only; existing/player staff and their patrols are never altered.
    var hired={}, surplus={}, gen=-1, retryUntil=0;
    function sync(){
        if(gen!==state.generation){hired={};surplus={};gen=state.generation;retryUntil=0;}
        var all=map.getAllEntities('staff');
        Object.keys(hired).forEach(function(k){
            var r=hired[k], staff=all.filter(function(x){return x.id===r.id&&x.name===r.name&&x.staffType===r.type&&x.orders===r.orders;})[0];
            if(!staff)delete hired[k];
        });
        return all;
    }
    function onResult(plan,res){
        if(!engines.actionGateway.validResult(res))return;
        if(plan.action==='staffhire'&&Number.isInteger(res.peep)){
            var staff=sync().filter(function(x){return x.id===res.peep;})[0];
            surplus={};if(staff)hired[staff.id]={id:staff.id,type:staff.staffType,name:staff.name,orders:staff.orders,month:date.monthsElapsed};
        }else if(plan.action==='stafffire'){
            if(map.getAllEntities('staff').some(function(x){return x.id===plan.args.id;})){defer();return;}
            delete hired[plan.args.id];surplus={};
        }else if(plan.action==='staffsetpatrolarea'&&hired[plan.args.id]){
            var p=map.getAllEntities('staff').filter(function(x){return x.id===plan.args.id;})[0];
            if(!p||!p.patrolArea){defer();return;}
            var record=hired[plan.args.id],tiles=p.patrolArea.tiles;
            if(plan.args.mode===2&&!tiles.length){record.patrol=false;delete record.area;delete record.quiet;}
            else if(plan.args.mode===0&&tiles.length){record.patrol=true;record.area=Object.assign({},plan.args);delete record.quiet;}
            else defer();
        }
    }
    function defer(){retryUntil=date.ticksElapsed+256;}
    function observe(e){
        // Native player edit, firing, or entity reuse drops ownership; only AI results re-register a hire.
        if(!e||!e.args||!e.result||!engines.actionGateway.validResult(e.result))return;
        if(e.action==='stafffire'||e.action==='staffsetname'||e.action==='staffsetorders')delete hired[e.args.id];
        if(e.action==='staffsetpatrolarea'&&hired[e.args.id]){hired[e.args.id].patrol=true;delete hired[e.args.id].area;}
    }
    function staffAdjust(s,targets){
        var all=sync(), month=s.month, pressure=!s.noMoney&&(engines.reserves.operatingProfit(month)||0)<0;
        var types=['handyman','security','mechanic'];
        // Two completed months of structural surplus and an operating loss are
        // required before dismissing one previously AI-hired, unassigned worker.
        for(var i=0;i<types.length;i++){
            var t=types[i], extra=s.staff[t]-targets[t];
            if(extra<2||!pressure||s.litter||engines.scenario.ratingRisk()||!s.open){delete surplus[t];continue;}
            if(surplus[t]===undefined)surplus[t]=month;
            if(month-surplus[t]<2)continue;
            var worker=all.filter(function(x){return x.staffType===t&&hired[x.id]&&!hired[x.id].patrol&&month-hired[x.id].month>=2&&x.patrolArea&&Array.isArray(x.patrolArea.tiles)&&x.patrolArea.tiles.length===0;})[0];
            if(worker)return {action:'stafffire',args:{id:worker.id},label:'Reduce sustained surplus '+t+' '+worker.name};
        }
        // Local litter hotspots: dedicate one nearby, AI-hired handyman when
        // another cleaner remains roaming. Never restrict mechanics/security.
        // Release an AI-defined patrol after sustained quiet; never clear a
        // user-defined area or a roaming worker assigned by the player.
        var entities=map.getAllEntities('litter');
        for(var a=0;a<all.length;a++){
            var person=all[a], own=hired[person.id], area=own&&own.area;
            if(!area||!person.patrolArea)continue;
            var tiles=person.patrolArea.tiles;
            if(!tiles.length||tiles.some(function(t){return t.x<area.x1||t.x>area.x2||t.y<area.y1||t.y>area.y2;})){delete own.area;continue;}
            if(entities.some(function(t){return t.x>=area.x1&&t.x<=area.x2+31&&t.y>=area.y1&&t.y<=area.y2+31;})){delete own.quiet;continue;}
            if(own.quiet===undefined)own.quiet=date.ticksElapsed;
            if(date.ticksElapsed-own.quiet>=1024)return {action:'staffsetpatrolarea',args:Object.assign({},area,{mode:2}),label:'Release quiet cleaner patrol '+person.name};
        }
        if(s.staff.handyman<2||s.litter<4||pressure)return null;
        var roaming=all.filter(function(x){return x.staffType==='handyman'&&x.patrolArea&&Array.isArray(x.patrolArea.tiles)&&!x.patrolArea.tiles.length;});
        if(roaming.length<2)return null;
        var litter=map.getAllEntities('litter'), spots={};
        for(var j=0;j<Math.min(256,litter.length);j++){
            var l=litter[j];if(!Number.isFinite(l.x)||!Number.isFinite(l.y)||l.x<0||l.y<0)continue;
            var gx=Math.floor(l.x/256),gy=Math.floor(l.y/256),k=gx+':'+gy;
            var cell=spots[k]||(spots[k]={x:gx*256,y:gy*256,n:0});cell.n++;
        }
        var cells=Object.keys(spots).map(function(k){return spots[k];}).sort(function(a,b){return b.n-a.n;});
        for(var j=0;j<cells.length;j++){
            var c=cells[j];if(c.n<4)break;
            if(all.some(function(x){return x.staffType==='handyman'&&hired[x.id]&&hired[x.id].patrol&&x.x>=c.x&&x.x<c.x+256&&x.y>=c.y&&x.y<c.y+256;}))continue;
            var worker=roaming.filter(function(x){return hired[x.id]&&!hired[x.id].patrol&&x.x>=c.x&&x.x<c.x+256&&x.y>=c.y&&x.y<c.y+256;})[0];
            if(worker&&map.size)return {action:'staffsetpatrolarea',args:{id:worker.id,x1:c.x,y1:c.y,x2:Math.min(c.x+224,(map.size.x-1)*32),y2:Math.min(c.y+224,(map.size.y-1)*32),mode:0},label:'Assign cleaner to local litter hotspot ('+c.n+')'};
        }
        return null;
    }

    function staffingPlan(s) {
        if (!state.autonomous || !state.staffing)return null;
        sync();if(date.ticksElapsed<retryUntil)return null;
        var active = s.open && (s.guests > 0 || s.openRides > 0), risk = engines.scenario.ratingRisk();
        var targets = { mechanic: s.openRides ? Math.ceil(s.openRides / 5) : 0,
            handyman: active ? Math.max(1, Math.ceil(s.guests / 150), Math.ceil(s.litter / 20)) : 0,
            security: active && s.guests > 0 ? Math.max(0, Math.round(s.guests / 350)) : 0 };
        if (risk && active){
            targets.handyman = Math.max(targets.handyman + 1, Math.ceil(s.guests / 85), Math.ceil(s.litter / 5));
            targets.mechanic = Math.max(targets.mechanic, Math.ceil(s.openRides / 3));
            if (s.guests >= 150)targets.security = Math.max(targets.security, Math.ceil(s.guests / 200));
        }
        targets.mechanic = engines.preventiveMaintenance.mechanicTarget(s,targets.mechanic);
        // Spread and workload count more than an arbitrary staff ceiling.
        var extent=map.size?Math.sqrt(map.size.x*map.size.y):0;
        if(active&&s.rides>0){
            targets.handyman=Math.max(targets.handyman,Math.ceil(s.litter/Math.max(5,20-extent/20)));
            targets.mechanic=Math.max(targets.mechanic,Math.ceil(s.openRides/Math.max(2,5-extent/160)));
        }
        var types = ['mechanic', 'handyman', 'security'], ids = { handyman: 0, mechanic: 1, security: 2 };
        var orders = { handyman: 7, mechanic: 3, security: 0 }, i, t;
        types.forEach(function(k){
            state.trace.push('Staff ' + k + ': ' + s.staff[k] + '/' + targets[k]);
        });
        if (!s.open || (!s.noMoney && s.cash < engines.reserves.financeReserve(s))) {
            state.trace.push('Hire blocked: ' + (!s.open ? 'park closed':'cash below staff reserve'));
            return !s.open||state.dry ? null:staffAdjust(s,targets);
        }
        for (i = 0; i < types.length; i++) {
            t = types[i];
            if (s.staff[t] < targets[t]) {
                return { action: 'staffhire', args: { autoPosition: true, staffType: ids[t], costumeIndex: 0, staffOrders: orders[t] },
                    label: 'Hire ' + t + ' (' + (s.staff[t] + 1) + '/' + targets[t] + ')' };
            }
        }
        return state.dry ? null:staffAdjust(s,targets);
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        staffingPlan: staffingPlan,
        onResult:onResult,
        observe:observe,
        defer:defer
    });
}
