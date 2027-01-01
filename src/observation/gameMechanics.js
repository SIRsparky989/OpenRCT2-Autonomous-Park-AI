/* v0.35.0 – Game Mechanics Intelligence. Read-only game knowledge.
 * Inspiration: Marcel Vos (LordMarcel), Park Value Explained, Guest Spawning
 * and Advertising, Harder Guest Generation, ride ticket prices and design guides;
 * Deurklink's park-value/guest-generation research. See GAME-MECHANICS.md.
 * Numeric facts verified against OpenRCT2 v0.5.8 native descriptors and source.
 * No game state, ratings, guest generation, ride age or objective is altered.
 */
function createGameMechanicsMotor(engines,registerInitializer){
    "use strict";
    var state,cache=null;
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    // Native ride-type ID -> [guest score, value multipliers E/I/N].
    // These are reference constants, not AI construction priorities. Live APIs
    // and measured results take precedence over estimates from the snapshot.
    var data={"0":[85,50,30,10],"1":[90,50,30,10],"2":[90,50,30,10],"3":[100,50,30,10],"4":[60,50,30,10],"5":[50,70,6,-10],"6":[60,70,6,-10],"7":[50,50,30,10],"8":[40,70,6,0],"9":[55,50,30,30],"10":[60,50,30,10],"11":[50,70,10,10],"12":[65,50,50,10],"13":[75,50,30,10],"14":[45,80,10,0],"15":[95,50,30,10],"16":[55,50,30,10],"17":[85,50,30,10],"18":[55,70,10,0],"19":[100,50,30,10],"20":[40,50,0,0],"21":[40,50,10,0],"22":[55,120,20,0],"23":[65,80,34,6],"24":[70,72,26,6],"25":[35,40,20,0],"26":[35,50,30,10],"27":[35,50,30,10],"28":[15,0,0,0],"30":[15,0,0,0],"32":[15,0,0,0],"33":[45,50,10,0],"35":[15,0,0,0],"36":[5,0,0,0],"37":[45,60,20,10],"38":[45,24,20,10],"39":[45,20,10,0],"40":[55,24,20,10],"41":[30,12,4,4],"42":[70,44,66,10],"43":[45,80,10,0],"44":[95,52,38,10],"45":[5,0,0,0],"46":[40,40,20,10],"47":[22,20,10,0],"48":[5,0,0,0],"49":[39,20,10,0],"50":[50,70,10,10],"51":[120,52,36,10],"52":[105,52,33,8],"53":[65,48,28,7],"54":[55,50,30,30],"55":[100,50,30,10],"57":[100,50,30,10],"59":[50,30,15,25],"60":[65,80,34,6],"61":[45,70,10,10],"62":[100,50,30,10],"63":[60,70,6,-10],"65":[65,48,28,7],"66":[70,50,30,10],"67":[23,50,30,10],"68":[120,51,32,10],"69":[45,50,50,10],"70":[35,50,25,0],"71":[22,15,8,0],"72":[45,50,10,10],"73":[80,50,30,10],"74":[60,50,30,10],"75":[70,44,66,10],"76":[55,50,30,30],"77":[35,50,30,10],"78":[40,70,6,0],"79":[65,80,34,6],"81":[45,50,10,0],"86":[75,50,30,10],"87":[60,50,30,10],"88":[70,60,20,10],"90":[55,50,30,10],"91":[100,50,30,10],"92":[120,52,36,10],"93":[50,70,10,10],"94":[55,50,30,30],"95":[60,50,30,10],"96":[120,52,36,10],"97":[80,52,36,10],"98":[65,50,30,10],"99":[105,52,33,4],"100":[90,50,30,10],"101":[120,51,32,10],"102":[105,52,33,4]};
    function num(n){return Number.isFinite(n)&&n>=0;}
    function clamp(n,a,b){return Math.max(a,Math.min(b,n));}
    function flag(name){try{return !!park.getFlag(name);}catch(e){return false;}}
    function bonus(type,r){try{if(r&&num(r.bonusValue)&&r.bonusValue<=65535)return r.bonusValue;}catch(e){}return data[type]?data[type][0]:null;}
    function age(r){return num(r.age)?Math.floor(r.age):Number.isFinite(r.buildDate)&&date.monthsElapsed>=r.buildDate?Math.floor(date.monthsElapsed-r.buildDate):null;}
    function agingDisabled(){try{return typeof cheats!=='undefined'&&cheats.disableRideValueAging===true;}catch(e){return false;}}
    function ageTerms(a){
        if(a<5)return [1,30];if(a<13)return [1,10];if(a<40)return [1,0];
        if(a<64)return [.75,0];if(a<88)return [9/16,0];if(a<104)return [27/64,0];
        if(a<120)return [81/256,0];if(a<128)return [81/512,0];if(a<200)return [81/1024,0];
        return [9/16,0];
    }
    function valueAt(type,ratings,a,duplicates){
        if(!data[type]||!ratings||ratings.length!==3||!ratings.every(function(v){return num(v)&&v<32767;})||!num(a))return null;
        var m=data[type],base=ratings.reduce(function(n,v,i){return n+Math.floor(v*m[i+1]/1024);},0),terms=ageTerms(a);
        var val=Math.floor(base*terms[0])+terms[1];
        return Math.max(0,duplicates?val-Math.floor(val/4):val);
    }
    function healthy(r){return r&&r.status==='open'&&!engines.incidentRecovery.broken(r)&&!engines.incidentRecovery.flag(r,10)&&r.brokenDown!==true&&r.crashed!==true;}
    function snapshot(){
        if(!engines.lifecycle.supported())return null;
        var tick=date.ticksElapsed,identity=state.generation+':'+state.epoch,month=date.monthsElapsed,disabled=agingDisabled();
        if(cache&&cache.identity===identity&&cache.month===month&&cache.disabled===disabled&&tick>=cache.tick&&tick-cache.tick<128)return cache;
        var x={tick:tick,identity:identity,month:month,disabled:disabled,counts:{},types:{},rows:[],baseCap:0,unknown:0,parkValue:park.value,guestCap:num(park.suggestedGuestMaximum)?park.suggestedGuestMaximum:null,difficult:flag('difficultGuestGeneration'),inconsistent:0};
        try{
            var rides=map.rides;
            rides.forEach(function(r){if(r.status==='open')x.counts[r.type]=(x.counts[r.type]||0)+1;});
            rides.forEach(function(r){
                if(!healthy(r))return;
                var b=bonus(r.type,r);if(b===null)x.unknown++;else x.baseCap+=b;
                var rv=engines.rideQuality.rating(r),a=age(r),dup=x.counts[r.type]>1,v=num(r.value)&&r.value<100000?r.value:null;
                var predicted=rv&&a!==null?valueAt(r.type,rv,disabled?0:a,dup):null;
                // Refuse to treat a static formula as fact when live native
                // age/value disagree (e.g. another game version or plugin).
                var calibrated=v!==null&&predicted!==null&&Math.abs(v-predicted)<=2;
                if(v!==null&&predicted!==null&&!calibrated)x.inconsistent++;
                var row={type:r.type,bonus:b,age:a,value:v,rating:rv,calibrated:calibrated,duplicates:dup,profit:Number.isFinite(r.profit)?r.profit:null,totalCustomers:num(r.totalCustomers)?r.totalCustomers:null,classification:r.classification,customers:engines.throughputAnalysis.windowEstimate(r)};
                x.rows.push(row);(x.types[r.type]||(x.types[r.type]=[])).push(row);
            });
        }catch(e){return null;}
        // Native cap is authoritative. Where absent, use only a complete normal
        // sum; the hard-mode extra station length cannot always be read exactly.
        if(x.guestCap===null&&!x.difficult&&!x.unknown)x.guestCap=Math.min(65535,x.baseCap);
        x.capSource=num(park.suggestedGuestMaximum)?'native':x.guestCap!==null?'descriptor estimate':'unknown';
        x.losses={};
        cache=x;return x;
    }
    function capacity(){
        var x=snapshot(),native=num(park.suggestedGuestMaximum),cap=native?park.suggestedGuestMaximum:x&&!flag('difficultGuestGeneration')&&!x.unknown?Math.min(65535,x.baseCap):null;
        if(!num(cap))return {cap:null,headroom:null,pressure:0,difficult:flag('difficultGuestGeneration'),baseSaturated:false,source:'unknown'};
        var count=num(park.guests)?park.guests:0,hard=flag('difficultGuestGeneration');
        // A soft cap is not physical capacity nor a hard maximum. Pressure
        // grows as headroom disappears, including when promotion pushes above it.
        var ratio=count/Math.max(1,cap),pressure=num(park.suggestedGuestMaximum)&&cap>0?clamp((ratio-.65)/.35,0,2):0;
        return {cap:cap,headroom:cap-count,pressure:pressure,difficult:hard,baseSaturated:!!(hard&&x&&!x.unknown&&x.baseCap>=1000),source:native?'native':'descriptor estimate'};
    }
    function futureLoss(months){
        var x=snapshot();if(!x||!num(months)||months<=0||x.disabled)return {loss:0,known:0,unknown:0};
        var horizon=Math.floor(months+(Number.isFinite(date.monthProgress)?date.monthProgress/65536:0));
        if(x.losses[horizon])return x.losses[horizon];
        var loss=0,customersLoss=0,known=0,unknown=0;
        x.rows.forEach(function(r){
            if(!r.calibrated||r.bonus===null||r.age===null){unknown++;return;}
            var projected=valueAt(r.type,r.rating,r.age+horizon,r.duplicates);
            if(projected===null){unknown++;return;}known++;
            // Stable-operation base contribution only; recent customers are
            // deliberately not assumed to persist until a scenario deadline.
            loss+=Math.max(0,r.value-projected)*40*r.bonus;
            if(r.customers!==null)customersLoss+=Math.max(0,r.value-projected)*10*r.customers;
        });
        return x.losses[horizon]={loss:Math.min(Math.max(0,x.parkValue||0),Math.round(loss)),known:known,unknown:unknown,customerLoss:Math.round(customersLoss)};
    }
    function preferenceFit(ratings,report){
        if(!ratings||!num(ratings[1])||!report||!report.preferences||report.preferences.length<12)return null;
        var n=report.preferences.length,fit=0,keys=report.mechanicsFits||(report.mechanicsFits={}),key=ratings[1];
        if(keys[key])return keys[key];
        report.preferences.forEach(function(p){
            // Native entry preference interval, adjusted for guest happiness.
            // Nausea, distance, queues, price and other rules can still prevent a ride.
            if(ratings[1]>=Math.max(0,p.min*100-p.happy)&&ratings[1]<=Math.min(p.max*100,1000)+p.happy)fit++;
        });
        return keys[key]={fit:fit/n,sample:n};
    }
    function ratingReference(d){return d&&!d.adapted?engines.coasterStrategy.reference(d):null;}
    function candidateCapacity(kind){
        var x=snapshot(),a=capacity(),rows=x&&kind&&x.types[kind.type],b=rows&&rows.length?rows[0].bonus:kind&&bonus(kind.type,null);
        if(b===null||b===undefined||!x||a.difficult&&x.unknown)return null;
        // Marginal base contribution is capped in harder generation parks.
        // Potential high-quality track bonus is ranked separately, never counted
        // as a guaranteed native contribution before a tested ride exists.
        return a.difficult?Math.min(b,Math.max(0,1000-x.baseCap)):b;
    }
    function typeBias(kind){
        if(!state.scenarioAware||!kind||kind.cat==='shop')return 0;
        var c=capacity(),x=snapshot(),gain=candidateCapacity(kind),score=0;
        if(c.cap!==null&&gain!==null)score+=Math.min(38,gain/3*c.pressure);
        if(c.difficult&&c.baseSaturated&&kind.tracked&&kind.cat==='rollercoaster')score+=Math.round(22*Math.min(1,c.pressure));
        if(x&&x.counts[kind.type]===1&&x.types[kind.type]&&x.types[kind.type].some(function(r){return r.value!==null&&r.value>0;}))score-=18;
        return Math.round(score);
    }
    function designBias(kind,d,evidence){
        if(!state.rideStatRequirements||!kind||!d||kind.cat!=='rollercoaster')return 0;
        var rv=evidence&&evidence.rating||ratingReference(d),c=capacity(),score=0;
        if(rv){
            // Native intensity penalties are already reflected in reference E;
            // do not apply them again. Avoid chasing unattractive high intensity.
            var fit=state.guestStatistics&&preferenceFit(rv,engines.guestStatistics.survey());
            if(fit)score+=Math.round((fit.fit-.5)*36);
            if(rv[1]>=1000)score-=Math.min(50,15+Math.floor((rv[1]-1000)/10));
        }
        if(state.scenarioAware&&c.difficult&&c.pressure>0){
            var length=engines.rideRequirements.approxLength(d);
            if(length!==null&&length>0){
                var potential=Math.min(1,length/600),quality=rv?Math.min(1,rv[0]/600):.55;
                score+=Math.round(Math.min(30,bonus(kind.type,null)||0)*potential*quality*Math.min(1,c.pressure));
            }
        }
        return score;
    }
    function projectBenefit(kind,d,cost,remaining){
        var x=snapshot();if(!x||!kind||kind.cat==='shop'||!num(cost))return null;
        var rows=x.types[kind.type]||[],b=rows.length?rows[0].bonus:bonus(kind.type,null),learned=d&&state.globalLearning?engines.globalMemory.assess(kind.type,d):null,rv=learned&&learned.rating||ratingReference(d),v=null,source='unknown',reference=rv;
        // Bad reference or measured quality is not an investment opportunity.
        if(rv&&(rv[0]<250||rv[1]>1000||rv[2]>750||kind.cat==='rollercoaster'&&engines.globalMemory.ratingEvidence(rv,false,false,kind.type).bad))return null;
        // Same-type local native results are useful but not proof for a new
        // layout. Prefer intact reference ratings; leave untested novel designs
        // unknown rather than substituting a made-up excitement value.
        if(rv){v=valueAt(kind.type,rv,0,!!x.counts[kind.type]);source=learned&&learned.rating?'measured layout estimate':'reference';}
        else {
            var known=rows.filter(function(r){return r.calibrated&&r.rating&&r.value>0;});
            if(known.length){known.sort(function(a,b){return valueAt(kind.type,a.rating,0,false)-valueAt(kind.type,b.rating,0,false);});reference=known[Math.floor((known.length-1)/2)].rating;v=valueAt(kind.type,reference,0,!!x.counts[kind.type]);source='local type estimate';}
        }
        if(v===null||b===null||x.types[kind.type]&&x.types[kind.type].some(function(r){return r.value!==null&&!r.calibrated;}))return null;
        var horizon=num(remaining)?Math.max(0,Math.floor(remaining-1)):0; // allow time to build and open
        var after=valueAt(kind.type,reference,x.disabled?0:horizon,!!x.counts[kind.type]);
        var liability=0;
        // Building the second of a type lowers existing ride values too.
        if(x.counts[kind.type]===1)rows.forEach(function(r){if(r.value!==null&&r.bonus!==null)liability+=Math.floor(r.value/4)*10*(4*r.bonus+(r.customers===null?0:r.customers));});
        var gain=Math.round(after*40*b-liability);
        return {gain:gain,cost:cost,source:source,duplicateLoss:Math.round(liability),ratio:gain/Math.max(1,cost)};
    }
    function projectBias(kind,d,cost,strategy){
        if(!state.scenarioAware||!strategy||!kind||kind.cat==='shop')return 0;
        var x=snapshot(),rows=x&&x.types[kind.type]||[],operating=0;
        // A small, contextual ROI hint based on actually operating comparable
        // rides, never a guaranteed revenue or a rule rejecting novel types.
        if(!flag('noMoney')&&num(cost)&&cost>0){
            var profits=rows.filter(function(r){return r.profit!==null&&r.totalCustomers>0&&r.age>=1;}).map(function(r){return r.profit;}).sort(function(a,b){return a-b;});
            if(profits.length)operating=Math.round(clamp(profits[Math.floor((profits.length-1)/2)]/cost*12,-12,12));
        }
        if(!strategy.valueUrgent)return operating;
        var b=projectBenefit(kind,d,cost,strategy.valueRemaining);
        if(!b)return operating;
        // Soft marginal value-per-capital ranking; never a quota or acceptance
        // condition. Uncertainty limits the influence of untested references.
        return operating+Math.round(clamp(b.ratio*14,-30,45)*(b.source==='measured layout estimate'?1:b.source==='reference'?.75:.5)*Math.min(2,strategy.valuePressure||1));
    }
    function researchBias(item,s){
        if(!state.scenarioAware||!item||item.type!=='ride')return 0;
        var k=engines.inventory.catalogKind(item.rideType);if(!k||k.cat==='shop')return 0;
        var cap=capacity(),m=candidateCapacity(k),x=snapshot(),novel=x&&!x.counts[k.type];
        return cap.cap===null||m===null?0:Math.round(Math.min(32,m/4*cap.pressure)+(novel&&cap.pressure>0?6:0)+(cap.difficult&&cap.baseSaturated&&k.tracked?10*Math.min(1,cap.pressure):0));
    }
    function priceAdvice(r,feedback,base,wait){
        if(!state.guestStatistics||!feedback||!num(base))return {factor:1,reason:''};
        var low=feedback.n>=12?feedback.low/feedback.n:0,report=engines.guestStatistics.survey(),rv=engines.rideQuality.rating(r),fit=preferenceFit(rv,report);
        // Keep real affordable rides available. High queue demand is evidence,
        // not permission to maximize every individual ticket.
        var factor=1,reason='';
        if(low>.20){factor*=1-Math.min(.35,low*.45);reason+=' | low guest cash';}
        if(fit&&fit.fit<.35&&wait<4){factor=Math.min(factor,.9);reason+=' | limited intensity audience';}
        return {factor:factor,reason:reason};
    }
    function entryAdvice(s,target){
        if(!state.scenarioAware||!num(target))return {target:target,reason:''};
        var c=capacity(),f=engines.guestDemand.sampleGuests(),low=f.n>=12?f.low/f.n:0,health=f.n>=12?f.happy/f.n/255:1;
        var factor=1;
        if(c.pressure>0&&low>.15)factor=Math.min(factor,1-Math.min(.30,low*.40));
        if(health<.5)factor=Math.min(factor,.8);
        return {target:Math.floor(target*factor),reason:factor<1?' | guest spending / satisfaction reserve':''};
    }
    function report(){
        var c=capacity(),x=snapshot();if(!x)return ['Unavailable in this park mode'];
        var loss=futureLoss(2);
        return ['Native game mechanics | reference OpenRCT2 v0.5.8','Soft guest cap: '+(c.cap===null?'unknown':c.cap+' | headroom '+c.headroom)+' ('+c.source+')','Native generation chance / tick: '+(num(park.guestGenerationProbability)?park.guestGenerationProbability+'/65535':'unknown'),'Harder guest generation: '+(c.difficult?'ON':'OFF')+' | base score '+x.baseCap+(x.unknown?' | unknown types '+x.unknown:''),'Entrance value / money: '+(num(park.totalRideValueForMoney)?engines.config.money(park.totalRideValueForMoney):'unknown'),'Native aging '+(x.disabled?'disabled by player':'normal')+' | calibrated '+loss.known+' | unknown '+loss.unknown+' | mismatches '+x.inconsistent,'Estimated base ride-value loss next 2 months: '+engines.config.money(loss.loss),'Possible additional throughput-related loss at current rate: '+engines.config.money(loss.customerLoss||0)+' (not guaranteed)','Measured park value (not cash): '+(num(park.value)?engines.config.money(park.value):'unknown'),'Company value: '+(Number.isFinite(park.companyValue)?engines.config.money(park.companyValue):Number.isFinite(park.value)&&Number.isFinite(park.cash)&&Number.isFinite(park.bankLoan)?engines.config.money(park.value+park.cash-park.bankLoan)+' (derived)':'unknown'),'Reference data and estimates never override native test results or safety. No exploits.'];
    }
    return Object.freeze({bonus:bonus,ageTerms:ageTerms,valueAt:valueAt,snapshot:snapshot,capacity:capacity,futureLoss:futureLoss,preferenceFit:preferenceFit,candidateCapacity:candidateCapacity,typeBias:typeBias,designBias:designBias,projectBenefit:projectBenefit,projectBias:projectBias,researchBias:researchBias,priceAdvice:priceAdvice,entryAdvice:entryAdvice,report:report});
}
