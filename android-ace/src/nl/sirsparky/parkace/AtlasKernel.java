package nl.sirsparky.parkace;

import org.json.*;
import java.util.*;

/** Detached numeric kernel. Never accesses OpenRCT2 or Android APIs. */
public final class AtlasKernel {
    private static double num(JSONObject a, String key) throws JSONException {
        Object o = a.get(key);
        if (!(o instanceof Number) || !Double.isFinite(((Number)o).doubleValue())) throw new JSONException("Invalid number: " + key);
        return ((Number)o).doubleValue();
    }
    private static boolean flag(JSONObject a,String k) throws JSONException {
        Object v=a.get(k); if (!(v instanceof Boolean)) throw new JSONException("Invalid flag: "+k);
        return (Boolean)v;
    }
    private static int integer(JSONObject a,String k,int min,int max) throws JSONException {
        double n=num(a,k); if(n!=Math.rint(n)||n<min||n>max)throw new JSONException("Invalid integer: "+k);return (int)n;
    }
    private static final class Root {
        final double x,y,z; final int index;
        Root(JSONObject j,int i) throws JSONException {x=num(j,"x");y=num(j,"y");z=num(j,"z");index=integer(j,"index",i,i);}
        double dist(double x,double y){return Math.abs(this.x-x)+Math.abs(this.y-y);}
    }
    private static final class Occupied {
        final double lo,hi; final boolean ghost,removable;
        Occupied(JSONObject o) throws JSONException {lo=num(o,"lo");hi=num(o,"hi");ghost=flag(o,"ghost");removable=flag(o,"removable");}
    }
    private static final class Cell {
        final double x,y,ground,top; final boolean wet,owned; final List<Occupied> occupied=new ArrayList<>();
        Cell(JSONObject j) throws JSONException {
            x=num(j,"x");y=num(j,"y");ground=num(j,"ground");top=num(j,"top");wet=flag(j,"wet");owned=flag(j,"owned");
            JSONArray a=j.getJSONArray("occupied");if(a.length()>64)throw new JSONException("Too many occupied intervals");
            for(int i=0;i<a.length();i++)occupied.add(new Occupied(a.getJSONObject(i)));
        }
        boolean volume(double z,boolean limited) {
            double h=32;if(z<16||z%8!=0||z+h>2032||z>1984||!owned)return false;
            if((wet&&z<top)||(!wet&&z<top&&z+h>ground))return false;
            if(limited&&z+h-ground>144)return false;
            for(Occupied o:occupied)if(o.ghost||o.hi<=o.lo||!(z+h<=o.lo||z>=o.hi||o.removable))return false;
            return true;
        }
    }
    private static final class Choice {
        final Cell c; final Root r; final double score; final int ed,alt; final String district;
        Choice(Cell c,Root r,double d,String id){
            this.c=c;this.r=r;district=id;score=12-Math.log(1+d)-(Math.abs(c.top-r.z)>64?2:0);
            double dx=c.x-r.x,dy=c.y-r.y;
            ed=Math.abs(dx)>=Math.abs(dy)?(dx>0?2:0):(dy>0?1:3);
            alt=Math.abs(dx)>=Math.abs(dy)?(dy!=0?(dy>0?1:3):(ed+1)%4):(dx!=0?(dx>0?2:0):(ed+1)%4);
        }
        JSONObject json() throws JSONException {
            return new JSONObject().put("origin",new JSONObject().put("x",c.x).put("y",c.y))
                .put("rootIndex",r.index).put("z",r.z).put("score",score).put("wet",c.wet)
                .put("district",district).put("preferredDir",ed).put("alternateDir",alt);
        }
    }
    private static final class District {
        final String id; final List<Choice> choices=new ArrayList<>();
        District(String id){this.id=id;}
        JSONObject json() throws JSONException {
            JSONArray a=new JSONArray();for(int i=0;i<Math.min(3,choices.size());i++)a.put(choices.get(i).json());
            return new JSONObject().put("id",id).put("room",choices.size()).put("choices",a);
        }
    }
    public static JSONArray rank(JSONObject input) throws JSONException {
        int cycle=integer(input,"cycle",0,Integer.MAX_VALUE);boolean limited=flag(input,"limited");
        JSONArray rr=input.getJSONArray("roots"),ss=input.getJSONArray("sectors");
        if(rr.length()>4096||ss.length()>45)throw new JSONException("Snapshot too large");
        List<Root> roots=new ArrayList<>();for(int i=0;i<rr.length();i++)roots.add(new Root(rr.getJSONObject(i),i));
        List<District> out=new ArrayList<>();int occupied=0;
        for(int i=0;i<ss.length();i++){
            JSONObject sector=ss.getJSONObject(i);String id=sector.getString("id");if(id.length()>64)throw new JSONException("Invalid sector id");
            double mx=num(sector,"x")*8+3,my=num(sector,"y")*8+3;
            JSONArray n=sector.getJSONArray("near"),cells=sector.getJSONArray("cells");
            if(n.length()>600||cells.length()>20)throw new JSONException("Sector too large");
            List<Root> near=new ArrayList<>();
            if(n.length()==0)near.addAll(roots);
            else for(int j=0;j<n.length();j++){
                Object v=n.get(j);if(!(v instanceof Number))throw new JSONException("Invalid root index");
                double x=((Number)v).doubleValue();if(!Double.isFinite(x)||x!=Math.rint(x)||x<0||x>=roots.size())throw new JSONException("Invalid root index");
                near.add(roots.get((int)x));
            }
            near.sort(Comparator.comparingDouble(r->r.dist(mx,my)));
            District district=new District(id);
            for(int j=0;j<cells.length();j++){
                if(Thread.currentThread().isInterrupted())throw new JSONException("Cancelled");
                Cell c=new Cell(cells.getJSONObject(j));occupied+=c.occupied.size();if(occupied>4096)throw new JSONException("Too many occupied intervals");
                Choice best=null;
                for(int k=0;k<Math.min(16,near.size());k++){
                    Root r=near.get(k);double d=r.dist(c.x,c.y);
                    if(d<3||!c.volume(r.z,limited))continue;
                    Choice a=new Choice(c,r,d,id);if(best==null||best.score<a.score)best=a;
                }
                if(best!=null)district.choices.add(best);
            }
            district.choices.sort((a,b)->Double.compare(b.score,a.score));
            if(!district.choices.isEmpty())out.add(district);
        }
        out.sort((a,b)->Integer.compare(b.choices.size(),a.choices.size()));
        JSONArray result=new JSONArray();
        if(out.size()<=6){for(District d:out)result.put(d.json());}
        else {result.put(out.get(0).json()).put(out.get(1).json());int rest=out.size()-2,offset=(int)(((long)cycle*3)%rest);for(int i=0;i<4;i++)result.put(out.get(2+(offset+i)%rest).json());}
        return result;
    }
}
