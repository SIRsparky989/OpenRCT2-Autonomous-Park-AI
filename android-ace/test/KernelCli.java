import java.io.*;
import org.json.*;
import nl.sirsparky.parkace.AtlasKernel;
public class KernelCli {
    public static void main(String[] args) throws Exception {
        BufferedReader in=new BufferedReader(new InputStreamReader(System.in,"UTF-8"));
        for(String line;(line=in.readLine())!=null;)System.out.println(AtlasKernel.rank(new JSONObject(line)).toString());
    }
}
