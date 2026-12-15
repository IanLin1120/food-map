import com.google.ai.edge.litertlm.*;
import java.nio.file.*; import java.util.*;
public class T {
  public static void main(String[] a) throws Exception {
    String model=a[0], be=a[1]; long t0=System.currentTimeMillis();
    Backend b = "gpu".equals(be)? new Backend.GPU(): new Backend.CPU(4, null);
    Backend vb = "gpu".equals(be)? new Backend.GPU(): new Backend.CPU(4, null);
    EngineConfig cfg = new EngineConfig(model, b, vb, null, 4096, null, System.getProperty("java.io.tmpdir"));
    Engine e = new Engine(cfg);
    try { e.initialize(); } catch (Throwable t) { System.out.println("RESULT INIT_FAIL "+t); return; }
    System.out.println("RESULT INIT_OK "+(System.currentTimeMillis()-t0)+"ms");
    Conversation c = e.createConversation(new ConversationConfig(Contents.Companion.of("你是讀取台灣收據的助手，只依照使用者指定的格式輸出。"), new ArrayList<Message>(), new ArrayList<ToolProvider>(), new SamplerConfig(1,1.0,0.0,0)));
    byte[] img = Files.readAllBytes(Paths.get("r.png"));
    List<Content> parts = new ArrayList<>(); parts.add(new Content.ImageBytes(img));
    parts.add(new Content.Text("讀這張收據，只輸出 JSON：{\"store\":店名,\"items\":[{\"name\":品名,\"qty\":數量,\"price\":金額}],\"total\":總額}"));
    long t1=System.currentTimeMillis(); final StringBuilder sb=new StringBuilder(); final Object lk=new Object(); final boolean[] fin={false}; final String[] err={null};
    c.sendMessageAsync(Contents.Companion.of(parts), new MessageCallback(){
      public void onMessage(Message m){ sb.append(m.toString()); }
      public void onDone(){ synchronized(lk){fin[0]=true;lk.notifyAll();} }
      public void onError(Throwable t){ err[0]=String.valueOf(t); synchronized(lk){fin[0]=true;lk.notifyAll();} }
    });
    synchronized(lk){ while(!fin[0]) lk.wait(1000); }
    System.out.println("RESULT GEN "+(System.currentTimeMillis()-t1)+"ms err="+err[0]);
    System.out.println("OUT<<"+sb+">>");
    c.close(); e.close();
  }
}
