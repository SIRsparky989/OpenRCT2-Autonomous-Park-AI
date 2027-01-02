/* ACE protocol 1: pure, resumable XYZ district ranking.
 * No game API, storage, sockets, GUI, or native action. Input: plain snapshots.
 * Native construction validation remains in Park AI. */
function createAceAtlasJob(input) {
    "use strict";
    var sectors=input.sectors, at=0, current=null, out=[], units=0, result=null, occupied=0;
    function dist(a,b){return Math.abs(a.x-b.x)+Math.abs(a.y-b.y);}
    function volume(c,z){
        var h=32;
        // Exact constructionSpace.volume(..., access=true, transition=false)
        // for the copied survey cell. Unknown/ghost geometry remains blocked.
        if(typeof z!=='number'||!isFinite(z)||z<16||z%8!==0||z+h>2032||z>1984||!c.owned)return false;
        if(c.wet&&z<c.top||!c.wet&&z<c.top&&z+h>c.ground)return false;
        if(input.limited&&z+h-c.ground>144)return false;
        return c.occupied.every(function(e){
            return !e.ghost&&Number.isFinite(e.lo)&&Number.isFinite(e.hi)&&e.hi>e.lo&&
                (z+h<=e.lo||z>=e.hi||e.removable);
        });
    }
    function one(){
        if(!current){
            if(at>=sectors.length){
                out.sort(function(a,b){return b.room-a.room;});
                if(out.length>6){
                    var top=out.slice(0,2),rest=out.slice(2),r=(input.cycle*3)%rest.length;
                    out=top.concat(rest.slice(r).concat(rest.slice(0,r)).slice(0,4));
                }
                result=out;return;
            }
            var s=sectors[at++];
            if(!s||typeof s.id!=='string'||!Number.isFinite(s.x)||!Number.isFinite(s.y)||!Array.isArray(s.near)||s.near.length>600||!Array.isArray(s.cells)||s.cells.length>20)throw Error('Invalid ACE sector');
            var mid={x:s.x*8+3,y:s.y*8+3},near=[];
            // Copy simple coordinates once per root, avoiding repeated cross-
            // context reads in the sort and inner cell loops.
            function add(i){
                if(!Number.isInteger(i)||i<0||i>=input.roots.length)throw Error('Invalid ACE root');
                var r=input.roots[i];if(!r||!Number.isFinite(r.x)||!Number.isFinite(r.y)||!Number.isFinite(r.z)||r.index!==i)throw Error('Invalid ACE root coordinates');
                near.push({x:r.x,y:r.y,z:r.z,index:i});
            }
            if(s.near.length){for(var ni=0;ni<s.near.length;ni++)add(s.near[ni]);}
            else{for(var ri=0;ri<input.roots.length;ri++)add(ri);}
            near.sort(function(a,b){return dist(a,mid)-dist(b,mid);});
            current={s:s,near:near.slice(0,16),i:0,choices:[]};
        }
        var a=current;
        if(a.i>=a.s.cells.length){
            a.choices.sort(function(x,y){return y.score-x.score;});
            if(a.choices.length)out.push({id:a.s.id,room:a.choices.length,choices:a.choices.slice(0,3)});
            current=null;return;
        }
        var c=a.s.cells[a.i++],best=null;
        if(!c||!Array.isArray(c.occupied)||c.occupied.length>64||(occupied+=c.occupied.length)>4096)throw Error('Invalid ACE cell');
        // One plain local cell; no proxy cross-talk in the volume inner loop.
        var cell={x:c.x,y:c.y,ground:c.ground,top:c.top,wet:c.wet,owned:c.owned,occupied:[]};
        for(var oi=0;oi<c.occupied.length;oi++){
            var o=c.occupied[oi];cell.occupied.push({lo:o.lo,hi:o.hi,ghost:o.ghost,removable:o.removable});
        }
        c=cell;
        for(var j=0;j<a.near.length;j++){
            var r=a.near[j],d=dist(c,r);
            if(d<3||!volume(c,r.z))continue;
            var score=12-Math.log(1+d)-(Math.abs(c.top-r.z)>64?2:0),dx=c.x-r.x,dy=c.y-r.y;
            var ed=Math.abs(dx)>=Math.abs(dy)?(dx>0?2:0):(dy>0?1:3);
            var alternate=Math.abs(dx)>=Math.abs(dy)?(dy?dy>0?1:3:(ed+1)%4):(dx?dx>0?2:0:(ed+1)%4);
            if(!best||best.score<score)best={origin:{x:c.x,y:c.y},rootIndex:r.index,z:r.z,score:score,wet:c.wet,district:a.s.id,preferredDir:ed,alternateDir:alternate};
        }
        if(best)a.choices.push(best);
    }
    return Object.freeze({
        step:function(maxUnits,maxMs){
            var start=Date.now(),n=0;
            while(result===null&&n<maxUnits&&(n===0||Date.now()-start<maxMs)){one();n++;units++;}
            return {done:result!==null,value:result,units:n,total:units,ms:Date.now()-start};
        }
    });
}
