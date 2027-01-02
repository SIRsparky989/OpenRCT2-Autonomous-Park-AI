package nl.sirsparky.parkexternal;
import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.util.AtomicFile;
import org.json.JSONObject;
import java.io.*;
import java.nio.charset.StandardCharsets;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.*;
import android.view.Gravity;
import android.widget.*;
public final class MainActivity extends Activity {
    private final Handler handler=new Handler(Looper.getMainLooper());
    private TextView status; private Button start,stop,export,restore;
    private final Runnable refresh=new Runnable(){public void run(){
        status.setText(ExternalService.status+"\n"+ExternalService.metrics+"\n127.0.0.1:47848");
        start.setEnabled(!ExternalService.running);stop.setEnabled(ExternalService.running);export.setEnabled(!ExternalService.running);restore.setEnabled(!ExternalService.running&&!knowledge().exists());handler.postDelayed(this,500);
    }};
    @Override public void onCreate(Bundle b){
        super.onCreate(b);LinearLayout l=new LinearLayout(this);l.setOrientation(LinearLayout.VERTICAL);l.setGravity(Gravity.CENTER_HORIZONTAL);
        int p=(int)(24*getResources().getDisplayMetrics().density);l.setPadding(p,p*2,p,p);
        TextView title=new TextView(this);title.setText("Park AI\nExternal Engine");title.setTextSize(26);title.setTextColor(Color.WHITE);l.addView(title);
        TextView description=new TextView(this);description.setText("\n167 AI motors run in this app, not inside OpenRCT2. Original GUI opens immediately in the game. Autonomous management, player training, observe only and explicit native-evidence Academy. Native construction is not yet enabled. Start the engine, then connect the bridge in your park.\n");description.setTextSize(16);l.addView(description);
        status=new TextView(this);status.setTextSize(16);l.addView(status);
        start=new Button(this);start.setText("Start external engine");l.addView(start);
        stop=new Button(this);stop.setText("Stop external engine");l.addView(stop);
        start.setOnClickListener(v->{try{startForegroundService(new Intent(this,ExternalService.class));
            if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},10);
        }catch(RuntimeException e){ExternalService.status="Cannot start: "+e.getClass().getSimpleName();}});
        stop.setOnClickListener(v->stopService(new Intent(this,ExternalService.class)));
        export=new Button(this);export.setText("Export learning backup");l.addView(export);
        restore=new Button(this);restore.setText("Restore backup into empty app");l.addView(restore);
        export.setOnClickListener(v->{Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/json").addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE,"Park-AI-External-Knowledge.json");startActivityForResult(i,41);});
        restore.setOnClickListener(v->{Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("application/json").addCategory(Intent.CATEGORY_OPENABLE);startActivityForResult(i,42);});
        setContentView(l);
    }
    private File knowledge(){return new File(getFilesDir(),"external-knowledge.json");}
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(result!=RESULT_OK||data==null||data.getData()==null||ExternalService.running)return;
        Uri uri=data.getData();
        try{
            if(request==41){
                if(!knowledge().isFile())throw new IOException("No saved learning yet");
                try(InputStream in=new AtomicFile(knowledge()).openRead();OutputStream out=getContentResolver().openOutputStream(uri,"wt")){
                    if(out==null)throw new IOException("Cannot open destination");byte[] b=new byte[16384];int n;while((n=in.read(b))!=-1)out.write(b,0,n);
                }
                Toast.makeText(this,"Learning backup exported",Toast.LENGTH_LONG).show();
            }else if(request==42){
                if(knowledge().exists())throw new IOException("Restore is only allowed in an empty app");
                byte[] bytes;
                try(InputStream in=getContentResolver().openInputStream(uri);ByteArrayOutputStream out=new ByteArrayOutputStream()){
                    if(in==null)throw new IOException("Backup unavailable");byte[] b=new byte[16384];int n;while((n=in.read(b))!=-1){if(out.size()+n>ExternalService.KNOWLEDGE_LIMIT)throw new IOException("Backup too large");out.write(b,0,n);}bytes=out.toByteArray();
                }
                JSONObject json=new JSONObject(new String(bytes,StandardCharsets.UTF_8));JSONObject memory=json.optJSONObject("autonomousParkAI.globalLearning.v1");
                if(memory==null||memory.optInt("schema")!=1||memory.optJSONObject("layouts")==null||memory.optJSONObject("motifs")==null)throw new IOException("Not a compatible external learning backup");
                AtomicFile f=new AtomicFile(knowledge());FileOutputStream stream=f.startWrite();try{stream.write(bytes);f.finishWrite(stream);}catch(IOException e){f.failWrite(stream);throw e;}
                Toast.makeText(this,"Learning backup restored",Toast.LENGTH_LONG).show();
            }
        }catch(Exception e){Toast.makeText(this,"Backup: "+e.getMessage(),Toast.LENGTH_LONG).show();}
    }
    @Override public void onResume(){super.onResume();handler.removeCallbacks(refresh);refresh.run();}
    @Override public void onPause(){handler.removeCallbacks(refresh);super.onPause();}
}
