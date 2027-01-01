/*
 * Autonomous Park AI v0.22.0 – finance/marketing
 * Owns marketing responsibilities.
 * Explicit dependencies: actionGateway, config, guestDemand, lifecycle, parkAnalysis, parkState, parkStorage, pricing, reserves, rideQuality, roundMonitor, scenario
 * Private variables and functions remain in this motor closure.
 */
function createMarketingMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    var CAMPAIGNS;
    var CAMPAIGN_COST;

    function marketingSpend(m){
        try{
            var a = park.getMonthlyExpenditure('marketing');
            return a && Number.isFinite(a[m]) ? Math.max(0, - a[m]):0;
        }catch (e){
            return 0;
        }
    }

    function marketingLedger(){
        var x = state.marketingLedger;
        if (!x || !x.active){
            x = state.marketingLedger = {active:{}, history:{}, spend:{}, observed:false, unknownUntil:0};
        }
        if (!x.observed){
            x.observed = true;
            if (marketingSpend(0) || marketingSpend(1))x.unknownUntil = engines.scenario.gameWeek() + 7;
        }
        if (!x.history)x.history = {};
        if (!x.spend)x.spend = {};
        return x;
    }

    function observedCampaign(args, source){
        if (!args || !Number.isInteger(args.type) || args.type < 0 || args.type >= CAMPAIGNS.length || !Number.isInteger(args.duration) || args.duration <= 0 || args.duration >= 256)return;
        var ledger = marketingLedger(), w = engines.scenario.gameWeek(), old = ledger.active[args.type], stamp = date.ticksElapsed;
        if (old && old.stamp === stamp && old.item === args.item && old.duration === args.duration)return;
        ledger.active[args.type] = {item:args.item, duration:args.duration, start:w, startMonth:engines.scenario.gameMonth(), until:w + args.duration + 1, stamp:stamp, guests:park.guests, admissions:Number.isFinite(park.totalAdmissions) ? park.totalAdmissions:null, source:source};
        var month = date.monthsElapsed;
        ledger.spend[month] = (ledger.spend[month] || 0) + CAMPAIGN_COST[args.type] * args.duration;
        Object.keys(ledger.spend).forEach(function(k){
            if ( + k < month - 2)delete ledger.spend[k];
        });
        engines.parkStorage.persistPark();
    }

    function observeMarketing(e){
        if (!engines.lifecycle.supported() || !e || e.action !== 'parkmarketing' || !engines.actionGateway.validResult(e.result))return;
        engines.parkStorage.restorePark();
        observedCampaign(e.args, 'native');
    }

    function activeMarketing(ledger){
        var w = engines.scenario.gameWeek(), out = [];
        Object.keys(ledger.active).forEach(function(k){
            var a = ledger.active[k];
            if (!a || !Number.isFinite(a.until)){
                delete ledger.active[k];
                return;
            }
            if (w < a.until){
                out.push( + k);
                return;
            }
            var admitted = Number.isFinite(a.admissions) && Number.isFinite(park.totalAdmissions) ? park.totalAdmissions - a.admissions:null, delta = park.guests - a.guests;
            ledger.history[k] = {week:w, net:delta, admitted:admitted, weak:admitted !== null && admitted <= 0};
            delete ledger.active[k];
            state.trace.push('Marketing ended: ' + CAMPAIGNS[k] + ' | net guests ' + delta + ' | arrivals ' + (admitted === null ? 'unknown':admitted) + ' (not causal attribution)');
        });
        return out;
    }

    // No monthly percentage cap, no profile campaign quota. Paid campaigns have
    // already reduced cash; do not subtract their spend a second time.
    function marketingCashLimit(s, c, ledger){
        if (s.noMoney || !Number.isFinite(s.cash))return 0;
        return Math.max(0, Math.floor(s.cash - engines.reserves.financeReserve(s)));
    }

    function clamp(v, lo, hi){return Math.max(lo,Math.min(hi,v));}

    // Planning estimates (not measured, guaranteed admissions).
    // OpenRCT2 v0.5.8 makes a campaign generation check per game tick;
    // a game week is 4096 ticks. The expected spawn rates below are derived
    // from the native campaign probabilities, in guests per week.
    function campaignRate(type, item, entry){
        var rates=[25,18.75,12.5,12.5,15.625,12.5], n=rates[type] || 0;
        if(type===0 && entry<40 || type===2 && entry<60)n/=8;
        if(type===1){
            var r=map.rides.filter(function(x){return x.id===item;})[0];
            if(!r || r.status!=='open')return 0;
            if(!r.price || !(r.price[0]>=3))n/=8;
        }
        if(type===5 && !map.rides.some(function(r){return r.id===item&&r.status==='open';}))return 0;
        if(type===3 && !map.rides.some(function(r){return r.status==='open'&&r.object&&r.object.shopItem===item;}))return 0;
        if((type===0||type===2)&&entry<=0)return 0;
        return n;
    }

    // Recurring operating cash, excluding construction, land, scenery and
    // marketing. Unknown historic figures never become fictitious income.
    function operatingLossPerWeek(s){
        if(s.month<1 || typeof park.getMonthlyExpenditure!=='function')return 0;
        var cats=['ride_runningcosts','park_entrance_tickets','park_ride_tickets','shop_sales','shop_stock','food_drink_sales','food_drink_stock','wages','research','interest'];
        var net=0;
        try{
            for(var i=0;i<cats.length;i++){
                var a=park.getMonthlyExpenditure(cats[i]);
                if(!a||!Number.isFinite(a[1]))return 0;
                net+=a[1];
            }
        }catch(e){return 0;}
        return Math.max(0,-net/4);
    }

    function marketingPlan(s){
        if (!state.marketing || s.noMoney || !park.getFlag('open') || park.getFlag('forbidMarketingCampaigns') || date.ticksElapsed < state.marketingRetryUntil)return null;
        var c=engines.scenario.scenarioStrategy(s),ledger=marketingLedger(),active=activeMarketing(ledger),week=engines.scenario.gameWeek();
        // Keep the original scenario/rating protection and unknown native
        // campaign hold. No new rule may overwrite an active campaign.
        if(c.o.status==='failed'||c.risk===2||c.o.type==='guestsAndRating'&&c.risk!==0||week<ledger.unknownUntil)return null;
        var rides=map.rides.filter(function(r){return r.classification==='ride'&&r.status==='open'&&engines.incidentRecovery.advertAllowed(r);});
        if(!rides.length)return null;
        var free=marketingCashLimit(s,c,ledger);
        if(free<=0)return null;
        // A recovered popular ride is an independent demand objective, even
        // after the park's visitor goal is reached. Start with one measured week.
        var recovered=active.indexOf(5)<0&&rides.filter(function(r){return !!engines.incidentRecovery.promotion(r);}).sort(function(a,b){
            return engines.incidentRecovery.promotion(b).popularity-engines.incidentRecovery.promotion(a).popularity;
        })[0];
        if(recovered){
            var cost=CAMPAIGN_COST[5], prices=rides.filter(function(r){return r.price&&Number.isFinite(r.price[0]);}),
                spend=prices.length&&engines.pricing.rideTicketsAllowed()?prices.reduce(function(n,r){return n+Math.max(0,r.price[0]);},0)/prices.length*Math.min(4,prices.length):0,
                admission=engines.pricing.entryAllowed()?Math.max(0,park.entranceFee||0):0,
                expected=campaignRate(5,recovered.id,admission)*.65, potential=(admission+spend)*expected,
                available=Math.max(0,free-Math.ceil(operatingLossPerWeek(s)));
            if(available>=cost&&potential>=cost)return {marketing:true,recoveryRide:recovered.id,action:'parkmarketing',args:{type:5,item:recovered.id,duration:1},
                label:'Recovery campaign: '+recovered.name,reason:'Verified retest | previously popular, demand still low | estimated visitor value '+engines.config.money(Math.round(potential)),
                score:248,limit:available,estimatedCost:cost,month:s.month};
        }
        if(c.guestGoal&&c.gap===0&&!c.guestAtRisk)return null;
        var p=state.profile,sample=engines.guestDemand.sampleGuests(),lowRatio=sample.n?clamp(sample.low/sample.n,0,1):0,
            happy=sample.n?clamp(sample.happy/sample.n/255,0,1):.65,
            rating=Number.isFinite(park.rating)?clamp(park.rating/1000,0,1):.65,
            mechanics=engines.gameMechanics.capacity(),capacity=mechanics.source==='native'&&mechanics.cap>0?mechanics.cap:null,
            headroom=capacity===null?0:Math.max(0,capacity-park.guests),
            growth=c.rate&&Number.isFinite(c.rate.net)?c.rate.net/4:null,
            entry=engines.pricing.entryAllowed()&&park.entranceFee>0?park.entranceFee:0,
            initial=Number.isFinite(park.guestInitialCash)&&park.guestInitialCash>0?park.guestInitialCash:0;
        // Styles only influence the desirability of discretionary growth and
        // investment. High goal pressure can justify any eligible combination.
        var style=[.85,1,1.15][p],health=clamp(rating*(.65+.35*happy),0,1),
            conversion=clamp(.25+.55*rating+.20*happy-.25*lowRatio,.10,.95);
        var horizon=c.remaining!==null?Math.max(.5,c.remaining*4):4+Math.sqrt(c.guestGoal?c.gap:headroom)/4;
        var target=c.guestGoal?c.gap/horizon:headroom/horizon*style*health;
        if(!c.guestGoal&&capacity!==null&&headroom<=0)return null;
        if(!c.guestGoal&&headroom<=0&&!(growth!==null&&growth<0))return null;

        function rideAppeal(r){
            var rv=engines.rideQuality.rating(r);
            if(!rv||rv[0]<=0)return null;
            var queue=(r.stations||[]).reduce(function(m,t){return Math.max(m,t.queueTime||0);},0);
            var fit=state.guestStatistics&&engines.gameMechanics.preferenceFit(rv,engines.guestStatistics.survey());
            var quality=rv[0]-Math.max(0,rv[1]-c.pref.limit)*.6-queue*25-(Number.isFinite(r.downtime)?r.downtime*8:0)-(fit?(1-fit.fit)*160:0);
            return {r:r,quality:clamp(quality/850,.12,1),rank:quality};
        }
        // Separate natural net growth from the portion of currently running
        // promotion already reflected in the observed growth-rate window.
        // This avoids counting both measured arrivals and all active ads again.
        var samples=state.growthSamples||[],first=samples[0],last=samples[samples.length-1],base=growth===null?0:growth,forecast=[];
        active.forEach(function(type){
            var a=ledger.active[type],rate=campaignRate(type,a.item,entry)*conversion;
            if(type===1||type===5){
                var ride=rides.filter(function(r){return r.id===a.item;})[0],appeal=ride&&rideAppeal(ride);
                rate*=appeal?appeal.quality:.12;
            }
            var start=Number.isFinite(a.startMonth)?a.startMonth:a.start/4;
            if(growth!==null&&first&&last&&last.m>first.m&&Number.isFinite(start)){
                base-=rate*clamp((last.m-start)/(last.m-first.m),0,1);
            }
            forecast.push({rate:rate,remaining:Math.max(0,a.until-week)});
        });
        function expectedNet(w){
            return base+forecast.reduce(function(n,a){return n+(a.remaining>=w?a.rate:0);},0);
        }
        var unmet=Math.max(0,target-expectedNet(1));
        if(unmet<=0)return null;

        var suitable=rides.map(rideAppeal).filter(Boolean).sort(function(a,b){return b.rank-a.rank||a.r.id-b.r.id;});
        var foods=map.rides.filter(function(r){
            return r.status==='open'&&(r.type===28||r.type===30)&&r.object&&Number.isInteger(r.object.shopItem)&&r.object.shopItem>=0&&r.object.shopItem<255;
        });
        var paidRides=engines.pricing.rideTicketsAllowed()?rides.filter(function(r){return r.price&&Number.isFinite(r.price[0])&&r.price[0]>0;}):[];
        var avgRide=paidRides.length?paidRides.reduce(function(n,r){return n+r.price[0];},0)/paidRides.length:0;
        var avgFood=foods.length?foods.reduce(function(n,r){return n+(r.price&&Number.isFinite(r.price[0])?Math.max(0,r.price[0]):0);},0)/foods.length:0;
        // Estimated visitor spending is inferred from actual prices, offerings
        // and starting cash; it is not a forecast of guaranteed profit.
        var visitorValue=entry+avgRide*(2+Math.log(1+rides.length))+avgFood*2;
        if(initial>0)visitorValue=Math.min(initial,Math.max(visitorValue,initial*.12));
        var pressure=unmet/(15+Math.max(0,expectedNet(1)));
        // Natural generation slows above the soft cap. Campaigns add guests
        // independently, but in a cash-stressed crowded park their retention
        // is uncertain; preserve the option for a genuine deadline shortfall.
        var value=visitorValue*style*health*(1-Math.min(.35,mechanics.pressure*lowRatio*.4));
        if(c.guestGoal){
            var goalValue=Math.max(visitorValue,initial,100)*(c.urgent?1+pressure:pressure);
            value+=goalValue;
        }
        var choices=[];
        function offer(type,item,quality,opportunity,label){
            if(active.indexOf(type)>=0)return;
            var h=ledger.history[type],confidence=1;
            // Admissions over a whole campaign are not causal attribution.
            // A recent zero/negative outcome is a soft discount, not a ban.
            if(h&&h.weak)confidence=1-.6/(1+Math.max(0,week-h.week));
            var spawn=campaignRate(type,item,entry);
            if(spawn>0)choices.push({type:type,item:item,label:label,rate:spawn*conversion*quality*confidence,spawn:spawn,opportunity:opportunity});
        }
        offer(4,0,1,0,'Park-wide visitor acquisition');
        if(suitable.length)offer(5,suitable[0].r.id,suitable[0].quality,0,'Advertise '+suitable[0].r.name);
        if(paidRides.length){
            var voucher=suitable.filter(function(a){return paidRides.indexOf(a.r)>=0;}).sort(function(a,b){
                return (b.rank-b.r.price[0]*2)-(a.rank-a.r.price[0]*2)||a.r.id-b.r.id;
            })[0];
            if(voucher)offer(1,voucher.r.id,voucher.quality,Math.max(0,voucher.r.price[0]),'Free ride voucher: '+voucher.r.name);
        }
        if(entry>0){
            offer(0,0,1,entry,'Free park entry');
            offer(2,0,1,entry/2,'Half-price entry');
        }
        if(foods.length){
            foods.sort(function(a,b){
                return ((a.price&&a.price[0])||0)-((b.price&&b.price[0])||0)||a.id-b.id;
            });
            offer(3,foods[0].object.shopItem,1,Math.max(0,foods[0].price&&foods[0].price[0]||0),'Free food/drink voucher');
        }

        // Try all native-supported durations that fit the actual demand horizon
        // and cash. A new week must justify its own incremental cost; do not
        // spend for weeks after forecast demand has been satisfied.
        var best=null,loss=operatingLossPerWeek(s),maxHorizon=Math.min(255,Math.max(1,Math.ceil(horizon)));
        choices.forEach(function(ch){
            var cost=CAMPAIGN_COST[ch.type],gap=c.guestGoal?c.gap:headroom>0?headroom:unmet*horizon,
                utility=0,used=0,limit=0,extraTotal=0;
            for(var w=1;w<=maxHorizon;w++){
                var available=Math.max(0,free-Math.ceil(loss*w));
                if(cost*w>available)break;
                var forecastNet=expectedNet(w),extra=Math.min(ch.rate,Math.max(0,target-forecastNet),Math.max(0,gap-forecastNet));
                // Part of the last week may fall beyond a timed objective.
                var fraction=c.remaining!==null?clamp(horizon-w+1,0,1):1;
                extra*=fraction;
                if(extra<=0)break;
                var confidence=1/(1+(w-1)/(1+Math.sqrt(horizon)));
                var marginal=value*extra*confidence-cost-ch.spawn*ch.opportunity;
                if(marginal<=0)break;
                utility+=marginal;used=w;limit=available;extraTotal+=extra;
                gap-=forecastNet+extra;
                if(gap<=0)break;
            }
            if(!used)return;
            // Prefer effective near-term action over merely paying more weeks.
            var rank=utility/(1+Math.sqrt(used)*.2);
            if(!best||rank>best.rank)best={ch:ch,duration:used,rank:rank,limit:limit,extra:extraTotal,cost:cost*used};
        });
        if(!best)return null;
        var ch=best.ch,dur=best.duration;
        return {marketing:true,action:'parkmarketing',args:{type:ch.type,item:ch.item,duration:dur},
            label:CAMPAIGNS[ch.type]+' for '+dur+' week'+(dur===1?'':'s'),
            reason:ch.label+' | net need '+unmet.toFixed(1)+'/week | active '+active.length+' | expected additional '+Math.round(best.extra)+' (estimate) | cost '+engines.config.money(best.cost)+' | cash above reserve '+engines.config.money(best.limit)+(c.urgent?' | visitor objective behind pace':'')+(mechanics.source==='native'?' | soft cap '+mechanics.cap+' (not throughput)':''),
            score:c.urgent?272:140,limit:best.limit,estimatedCost:best.cost,month:s.month};
    }

    function runMarketing(plan){
        var round = engines.roundMonitor.latestRound(), epoch = state.epoch, generation = state.generation;
        state.busy = true;
        engines.roundMonitor.outcome(round, 'Marketing query');
        engines.roundMonitor.event(round, 'PLAN', plan.label + ' | ' + plan.reason);
        function alive(){
            return generation === state.generation && epoch === state.epoch && state.running && !state.dry && engines.lifecycle.supported() && !context.paused && state.marketing;
        }
        function done(ok, msg){
            if (generation !== state.generation)return;
            if (!ok)state.marketingRetryUntil = date.ticksElapsed + 256;
            state.decision = msg;
            engines.roundMonitor.event(round, ok ? 'MARKETING ACCEPTED':'MARKETING DEFERRED', msg);
            engines.roundMonitor.outcome(round, ok ? 'Completed':'Deferred');
            engines.lifecycle.finish();
            engines.roundMonitor.log(msg);
        }
        try{
            context.queryAction(plan.action, plan.args, function(q){
                try{
                    if (!alive()){
                        done(false, 'Marketing interrupted');
                        return;
                    }
                    var fresh = engines.parkAnalysis.analyse(), cur = marketingPlan(fresh);
                    if (!cur || JSON.stringify(cur.args) !== JSON.stringify(plan.args) || !engines.actionGateway.validResult(q) || !Number.isSafeInteger(q.cost) || q.cost < 0 || q.cost > Math.min(plan.limit, cur.limit, plan.estimatedCost, cur.estimatedCost) || fresh.cash - q.cost < engines.reserves.financeReserve(fresh)){
                        done(false, 'Marketing quote declined: changed demand, restrictions or budget');
                        return;
                    }
                    engines.roundMonitor.event(round, 'EXECUTE', plan.label + ' | ' + engines.config.money(q.cost));
                    context.executeAction(plan.action, plan.args, function(r){
                        try{
                            if (generation !== state.generation)return;
                            if (!engines.actionGateway.validResult(r)){
                                done(false, 'Native marketing rejected: ' + engines.actionGateway.errorText(r));
                                return;
                            }
                            observedCampaign(plan.args, 'AI');
                            if(typeof plan.recoveryRide==='number')engines.incidentRecovery.promoted(plan.recoveryRide);
                            state.actions++;
                            done(true, 'Done: ' + plan.label);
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

    // Advertising. v0.5.8 exposes the native action, but not a readable active
    // campaign list. We track observed accepted native actions plus expiry, and
    // conservatively hold on loading an older save with unknown marketing expense.
    registerInitializer(46, function () {
        CAMPAIGNS = ['Free park entry','Free ride','Half-price entry','Free food / drink','Park advertising','Ride advertising'];
    });

    registerInitializer(47, function () {
        CAMPAIGN_COST = [500,500,500,500,3500,2000];
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        marketingPlan: marketingPlan,
        observeMarketing: observeMarketing,
        runMarketing: runMarketing
    });
}
