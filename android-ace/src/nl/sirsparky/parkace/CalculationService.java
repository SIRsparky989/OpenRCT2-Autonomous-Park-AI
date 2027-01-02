package nl.sirsparky.parkace;

import android.app.*;
import android.content.Intent;
import android.os.IBinder;
import android.os.SystemClock;
import org.json.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;

/** Single bounded background worker on loopback. No game state, disk or Internet endpoints. */
public final class CalculationService extends Service {
    static final int PORT=47847, MAX=1024*1024;
    static volatile boolean running=false;
    static volatile String status="Stopped";
    static volatile long jobs=0,lastMs=0;
    private volatile boolean stopping;
    private volatile ServerSocket listener;
    private volatile Socket current;
    private Thread worker;
    @Override public IBinder onBind(Intent intent){return null;}
    @Override public int onStartCommand(Intent intent,int flags,int startId){
        if(intent!=null&&"STOP".equals(intent.getAction())){stopSelf();return START_NOT_STICKY;}
        if(worker!=null)return START_NOT_STICKY;
        NotificationManager nm=getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel("ace","Park AI calculation engine",NotificationManager.IMPORTANCE_LOW));
        PendingIntent open=PendingIntent.getActivity(this,0,new Intent(this,MainActivity.class),PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stop=PendingIntent.getService(this,1,new Intent(this,CalculationService.class).setAction("STOP"),PendingIntent.FLAG_IMMUTABLE);
        Notification notification=new Notification.Builder(this,"ace").setSmallIcon(android.R.drawable.ic_menu_manage)
            .setContentTitle("Park AI Calculation Engine").setContentText("Local worker • tap to see status")
            .setContentIntent(open).setOngoing(true).addAction(new Notification.Action.Builder(null,"Stop",stop).build()).build();
        startForeground(47,notification);stopping=false;running=true;status="Starting";
        worker=new Thread(this::serve,"ACE-Android-worker");worker.start();
        return START_NOT_STICKY;
    }
    private static String frame(Socket s) throws IOException {
        InputStream in=new BufferedInputStream(s.getInputStream());ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        long deadline=SystemClock.elapsedRealtime()+2500;
        int depth=0;boolean quoted=false,escape=false;
        for(int b;(b=in.read())!=-1;){
            if(SystemClock.elapsedRealtime()>deadline||bytes.size()>=MAX)throw new IOException("Frame too large or slow");
            if(b==10)return bytes.toString("UTF-8");
            if(quoted){if(escape)escape=false;else if(b==92)escape=true;else if(b==34)quoted=false;}
            else if(b==34)quoted=true;
            else if(b==123||b==91){if(++depth>16)throw new IOException("Nested frame");}
            else if(b==125||b==93){if(--depth<0)throw new IOException("Invalid frame");}
            bytes.write(b);
        }
        throw new EOFException("Incomplete frame");
    }
    private static JSONObject handle(JSONObject request) throws JSONException {
        if(request.getInt("protocol")!=3)throw new JSONException("Unsupported protocol");
        String id=request.getString("id");if(id.length()>160)throw new JSONException("Invalid ID");
        JSONObject result=new JSONObject().put("protocol",3).put("id",id);
        String kind=request.getString("kind");
        if("hello".equals(kind))return result.put("kind","hello").put("kernel","atlas.v1");
        if(!"atlas.v1".equals(kind))throw new JSONException("Unsupported job");
        String token=request.getString("token");if(token.length()>200)throw new JSONException("Invalid token");
        long start=SystemClock.elapsedRealtime();JSONArray value=AtlasKernel.rank(request.getJSONObject("input"));
        lastMs=SystemClock.elapsedRealtime()-start;jobs++;
        return result.put("kind","result").put("token",token).put("value",value).put("ms",lastMs);
    }
    private void serve(){
        try(ServerSocket server=new ServerSocket()){
            listener=server;
            server.setReuseAddress(true);server.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"),PORT),1);
            status="Listening • ready";
            while(!stopping){
                try(Socket s=server.accept()){
                    current=s;s.setSoTimeout(2000);s.setTcpNoDelay(true);
                    JSONObject response=handle(new JSONObject(frame(s)));
                    OutputStream out=s.getOutputStream();out.write((response.toString()+"\n").getBytes(StandardCharsets.UTF_8));out.flush();
                }catch(IOException|JSONException|RuntimeException e){if(stopping)break;}
                finally{current=null;}
            }
        }catch(IOException e){if(!stopping)status="Cannot bind local port: "+e.getClass().getSimpleName();}
        finally{running=false;listener=null;if(!stopping)stopSelf();}
    }
    @Override public void onDestroy(){
        stopping=true;running=false;status="Stopped";
        try{if(current!=null)current.close();}catch(IOException ignored){}
        try{if(listener!=null)listener.close();}catch(IOException ignored){}
        if(worker!=null)worker.interrupt();
        stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy();
    }
}
