package nl.sirsparky.parkexternal;
import android.app.*;
import android.content.Intent;
import android.os.IBinder;
import android.os.SystemClock;
import android.util.AtomicFile;
import com.whl.quickjs.android.QuickJSLoader;
import com.whl.quickjs.wrapper.QuickJSContext;
import org.json.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
public final class ExternalService extends Service {
    static final int PORT=47848,MAX=524288;
    static volatile boolean running=false;
    static volatile String status="Stopped",metrics="No park session";
    private volatile boolean stopping;
    private volatile ServerSocket listener;
    private volatile Socket current;
    private Thread worker;
    @Override public IBinder onBind(Intent intent){return null;}
    @Override public int onStartCommand(Intent intent,int flags,int id){
        if(intent!=null&&"STOP".equals(intent.getAction())){stopSelf();return START_NOT_STICKY;}
        if(worker!=null)return START_NOT_STICKY;
        NotificationManager nm=getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel("external","Park AI External Engine",NotificationManager.IMPORTANCE_LOW));
        PendingIntent open=PendingIntent.getActivity(this,0,new Intent(this,MainActivity.class),PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stop=PendingIntent.getService(this,1,new Intent(this,ExternalService.class).setAction("STOP"),PendingIntent.FLAG_IMMUTABLE);
        Notification n=new Notification.Builder(this,"external").setSmallIcon(android.R.drawable.ic_menu_manage).setContentTitle("Park AI External Engine")
            .setContentText("Local AI process • tap to see park status").setContentIntent(open).setOngoing(true).addAction(new Notification.Action.Builder(null,"Stop",stop).build()).build();
        startForeground(48,n);stopping=false;running=true;status="Starting";
        worker=new Thread(this::serve,"ParkAI-External-QuickJS");worker.start();return START_NOT_STICKY;
    }
    private String asset(String name)throws IOException{
        try(InputStream in=getAssets().open(name);ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] buf=new byte[16384];int n;while((n=in.read(buf))!=-1)out.write(buf,0,n);return out.toString("UTF-8");
        }
    }
    private static String frame(InputStream in)throws IOException{
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();long deadline=SystemClock.elapsedRealtime()+18000;
        boolean quoted=false,escape=false;int depth=0;
        for(int b;(b=in.read())!=-1;){
            if(SystemClock.elapsedRealtime()>deadline||bytes.size()>=MAX)throw new IOException("Oversize/slow frame");
            if(b==10)return bytes.toString("UTF-8");
            if(quoted){if(escape)escape=false;else if(b==92)escape=true;else if(b==34)quoted=false;}
            else if(b==34)quoted=true;
            else if(b==123||b==91){if(++depth>24)throw new IOException("Nested frame");}
            else if(b==125||b==93){if(--depth<0)throw new IOException("Invalid frame");}
            bytes.write(b);
        }
        throw new EOFException("Peer disconnected");
    }
    static final int KNOWLEDGE_LIMIT=8*1024*1024;
    static String readKnowledge(ExternalService service)throws IOException{
        AtomicFile f=new AtomicFile(new File(service.getFilesDir(),"external-knowledge.json"));
        try(FileInputStream in=f.openRead(); ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] b=new byte[16384];int n;while((n=in.read(b))!=-1){if(out.size()+n>KNOWLEDGE_LIMIT)throw new IOException("Knowledge limit");out.write(b,0,n);}return out.toString("UTF-8");
        }catch(FileNotFoundException ex){return "{}";}
    }
    private void persistKnowledge(String json)throws IOException{
        byte[] bytes=json.getBytes(StandardCharsets.UTF_8);if(bytes.length>KNOWLEDGE_LIMIT)throw new IOException("Knowledge storage limit");
        AtomicFile f=new AtomicFile(new File(getFilesDir(),"external-knowledge.json"));
        FileOutputStream out=f.startWrite();
        try{out.write(bytes);f.finishWrite(out);}catch(IOException ex){f.failWrite(out);throw ex;}
    }
    private void serve(){
        try{
            QuickJSLoader.init();
            final String mirror=asset("mirror.js"),ui=asset("ui.js"),engine=asset("engine.js");
            try(ServerSocket server=new ServerSocket()){
                listener=server;server.setReuseAddress(true);server.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"),PORT),1);
                status="Listening • ready";
                while(!stopping){
                    try(Socket s=server.accept()){
                        current=s;s.setSoTimeout(18000);s.setTcpNoDelay(true);status="Starting isolated JavaScript runtime";
                        QuickJSContext js=QuickJSContext.create();
                        try{
                            js.evaluate(mirror+"\n;0;","mirror.js");js.evaluate(ui+"\n;0;","ui.js");js.evaluate("externalRestoreShared("+JSONObject.quote(readKnowledge(this))+");0;","knowledge.js");js.evaluate(engine+"\n;0;","engine.js");
                            InputStream input=new BufferedInputStream(s.getInputStream());OutputStream output=s.getOutputStream();
                            while(!stopping){
                                String raw=frame(input);
                                JSONObject check=new JSONObject(raw); // syntax and version before calling the bundled interpreter
                                if(check.optInt("protocol")!=6)throw new IOException("Wrong protocol");
                                final Object v=js.evaluate("externalReceive("+JSONObject.quote(raw)+")","protocol-frame.js");
                                if(!(v instanceof String))throw new IOException("Host did not return JSON text");
                                Object knowledge=js.evaluate("externalExportShared()","storage.js");if(knowledge instanceof String&&!((String)knowledge).isEmpty())persistKnowledge((String)knowledge);
                                String reply=(String)v;if(reply.length()>65535)throw new IOException("Oversize response");
                                JSONObject j=new JSONObject(reply),e=j.getJSONObject("engine");
                                status="Connected • "+j.getString("phase");
                                metrics="Mirror: "+j.getInt("mirror")+"/"+j.getInt("total")+" tiles\nMotors loaded: "+j.getInt("motors")+"\nCycles: "+e.optInt("cycles")+" | Actions: "+e.optInt("actions")+"\nWorker "+j.optInt("workerMs")+"/"+j.optInt("workerPeak")+" ms last/peak\n"+e.optString("decision");
                                output.write((reply+"\n").getBytes(StandardCharsets.UTF_8));output.flush();
                            }
                        }finally{js.destroy();}
                    }catch(EOFException e){if(!stopping)status="Listening • previous session ended";}
                    catch(Exception e){if(!stopping){status="Listening • session stopped";metrics="Last session: "+String.valueOf(e.getMessage()).substring(0,Math.min(180,String.valueOf(e.getMessage()).length()));}}
                    finally{current=null;}
                }
            }
        }catch(Throwable e){if(!stopping){status="Engine unavailable";metrics=e.getClass().getSimpleName()+": "+e.getMessage();}}
        finally{running=false;listener=null;if(!stopping)stopSelf();}
    }
    @Override public void onDestroy(){
        stopping=true;running=false;status="Stopped";
        try{if(current!=null)current.close();}catch(IOException ignored){}
        try{if(listener!=null)listener.close();}catch(IOException ignored){}
        if(worker!=null)worker.interrupt();stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy();
    }
}
