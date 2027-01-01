/* One train's tick-based measurement accumulator. Inspired by Live Ride Measurements
 * (Felix Janus / Phelicks, v0.4.0); independently implemented, without its UI.
 * Game ticks, not wall-clock seconds: valid under fast-forward and pause. */
function createTelemetryRunMotor(engines, registerInitializer){
    "use strict";
    function finite(v){return typeof v==='number'&&isFinite(v);}
    function station(s){return ['waiting_to_depart','waiting_for_passengers','unloading_passengers','moving_to_end_of_station','waiting_for_passengers_to_board'].indexOf(s)>=0;}
    function travelling(s){return ['departing','travelling','travelling_boat','arriving','travelling_cable_lift','travelling_dodgems'].indexOf(s)>=0;}
    function create(){return {ticks:0,moving:0,speedSum:0,maxSpeed:0,metres:0,gTicks:0,positive:null,negative:null,lateral:null,airTicks:0,reverseTicks:0,blockTicks:0,liftTicks:0,blocks:[],pieces:{},lastPiece:null,lastType:null,lastSection:null,sectionTicks:0,smoothV:null,smoothL:null,distinct:{},distinctCount:0,hadTravel:false};}
    function sectionOf(car,r,run,key){
        if(key===run.lastPiece)return run.lastSection;
        if(engines.trackControls.role(car.trackLocation.trackType)==='blockBrake')return 'block';
        var t=car.trackLocation;
        if(!t||!finite(car.x)||!finite(car.y)||!finite(t.z))return 'travel';
        var x=Math.floor(car.x/32),y=Math.floor(car.y/32);
        if(!engines.mapSurvey.inside(x,y))return 'travel';
        var es=map.getTile(x,y).elements;
        for(var i=0;i<es.length;i++){
            var e=es[i];
            if(e.type!=='track'||e.isGhost||e.ride!==r.id||e.baseZ!==t.z||e.trackType!==t.trackType)continue;
            if(engines.trackControls.role(e.trackType)==='blockBrake')return 'block';
            if(e.hasChainLift||e.hasCableLift||e.chainLift)return 'lift';
        }
        return 'travel';
    }
    function add(run,car,r){
        if(!finite(car.velocity)||Math.abs(car.velocity)>50000000)return false;
        var v=Math.abs(car.velocity), speed=v*9/262144*1.609344;
        run.ticks++;run.hadTravel=run.hadTravel||travelling(car.status);
        if(v>32768){run.moving++;run.speedSum+=speed;}
        run.maxSpeed=Math.max(run.maxSpeed,speed);
        // Fixed-point approximate travelled distance per simulation tick.
        run.metres+=Math.abs(car.velocity+(finite(car.acceleration)?car.acceleration:0))*42/67108864;
        if(car.velocity<0)run.reverseTicks++;
        var g=car.gForces, hasG=g&&finite(g.verticalG)&&finite(g.lateralG)&&Math.abs(g.verticalG)<=3000&&Math.abs(g.lateralG)<=3000;
        var vert=null,lat=null;
        if(hasG){
            vert=g.verticalG/100;lat=g.lateralG/100;
            run.smoothV=run.smoothV===null?vert:(vert+run.smoothV)/2;
            run.smoothL=run.smoothL===null?lat:(lat+run.smoothL)/2;
            run.gTicks++;run.positive=run.positive===null?run.smoothV:Math.max(run.positive,run.smoothV);
            run.negative=run.negative===null?run.smoothV:Math.min(run.negative,run.smoothV);
            run.lateral=run.lateral===null?Math.abs(run.smoothL):Math.max(run.lateral,Math.abs(run.smoothL));
            if(run.smoothV<=0&&v>32768)run.airTicks++;
        }
        var t=car.trackLocation, type=t&&t.trackType;
        if(!Number.isInteger(type)||type<0||type>65535||!finite(t.x)||!finite(t.y)||!finite(t.z)){run.lastPiece=null;run.lastType=null;run.previousType=null;return true;}
        var key=[t.x,t.y,t.z,type].join(':');
        var section=sectionOf(car,r,run,key);
        if(section!==run.lastSection){
            if(run.lastSection&&run.blocks.length<64)run.blocks.push([run.lastSection,run.sectionTicks]);
            run.sectionTicks=0;
        }
        run.sectionTicks++;if(section==='block')run.blockTicks++;if(section==='lift')run.liftTicks++;
        if(!run.distinct[key]&&run.distinctCount<1600){run.distinct[key]=true;run.distinctCount++;}
        if(key!==run.lastPiece){
            run.previousType=run.lastType;run.lastType=type;run.lastPiece=key;run.lastSection=section;
        }
        // Directed adjoining piece types, never world positions in shared knowledge.
        // Reverse-running samples are retained in lap stats, but not forward pair advice.
        if(car.velocity>32768&&hasG&&run.previousType!==null&&run.previousType!==undefined&&section==='travel'&&
            !engines.trackLibrary.stationPiece(type)&&!engines.trackLibrary.stationPiece(run.previousType)){
            var id=run.previousType+','+type,m=run.pieces[id];
            if(!m&&Object.keys(run.pieces).length<96)m=run.pieces[id]={n:0,high:0,air:0,speed:0};
            if(m){m.n++;m.speed+=speed;if(run.smoothV>4.5||run.smoothV< -2||Math.abs(run.smoothL)>1.8)m.high++;if(run.smoothV<=0)m.air++;}
        }
        return true;
    }
    function round(n){return n===null?null:Math.round(n*100)/100;}
    function finish(r,complete){
        if(!r.hadTravel||r.moving<4||r.distinctCount<2||r.ticks<8)return null;
        var pairs={};
        Object.keys(r.pieces).filter(function(k){return r.pieces[k].n>=3;}).sort(function(a,b){return r.pieces[b].n-r.pieces[a].n||(a<b?-1:1);}).slice(0,32).forEach(function(k){
            var p=r.pieces[k];pairs[k]={n:p.n,high:p.high,air:p.air,speed:round(p.speed/p.n)};
        });
        var sections=r.blocks.slice();if(r.lastSection&&sections.length<64)sections.push([r.lastSection,r.sectionTicks]);
        return {complete:!!complete,ticks:r.ticks,moving:r.moving,maxSpeed:round(r.maxSpeed),avgSpeed:round(r.speedSum/r.moving),
            metres:round(r.metres),gTicks:r.gTicks,positive:round(r.positive),negative:round(r.negative),lateral:round(r.lateral),
            airTicks:r.airTicks,reverseTicks:r.reverseTicks,blockTicks:r.blockTicks,liftTicks:r.liftTicks,sections:sections,distinct:r.distinctCount,pairs:pairs};
    }
    return Object.freeze({station:station,travelling:travelling,create:create,add:add,finish:finish});
}
