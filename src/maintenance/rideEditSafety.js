/* v0.31.0: closing a ride is not proof its test vehicles stopped. Fail closed. */
function createRideEditSafetyMotor(engines,registerInitializer){
    "use strict";
    function reason(r){
        if(!r||r.status!=='closed')return 'ride not closed';
        if(!engines.rideQuality.emptyRide(r))return 'guests still present or unknown occupancy';
        if(!Array.isArray(r.vehicles))return 'vehicle list unavailable';
        for(var i=0;i<r.vehicles.length;i++){
            var c=typeof map.getEntity==='function'&&map.getEntity(r.vehicles[i]);
            if(!c||c.ride!==r.id)return 'vehicle identity unavailable';
            if(c.isCrashed||typeof c.velocity!=='number'||c.velocity!==0||
                ['waiting_for_passengers','waiting_to_depart','unloading_passengers','unloading_passengers_1c'].indexOf(c.status)<0)
                return 'train '+r.vehicles[i]+' not verified stationary at station';
        }
        return '';
    }
    function safe(r){return !reason(r);}
    return Object.freeze({reason:reason,safe:safe});
}
