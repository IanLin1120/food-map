import com.google.ai.edge.litertlm.*;
import java.nio.file.*; import java.util.*;
public class T {
  static String run(Engine e, String sys, String prompt, byte[] img) throws Exception {
    Conversation c = e.createConversation(new ConversationConfig(Contents.Companion.of(sys), new ArrayList<Message>(), new ArrayList<ToolProvider>(), new SamplerConfig(1,1.0,0.0,0)));
    List<Content> parts = new ArrayList<>(); if (img != null) parts.add(new Content.ImageBytes(img)); parts.add(new Content.Text(prompt));
    final StringBuilder sb=new StringBuilder(); final Object lk=new Object(); final boolean[] fin={false}; final String[] err={null};
    c.sendMessageAsync(Contents.Companion.of(parts), new MessageCallback(){
      public void onMessage(Message m){ sb.append(m.toString()); }
      public void onDone(){ synchronized(lk){fin[0]=true;lk.notifyAll();} }
      public void onError(Throwable t){ err[0]=String.valueOf(t); synchronized(lk){fin[0]=true;lk.notifyAll();} }
    });
    synchronized(lk){ while(!fin[0]) lk.wait(1000); }
    c.close(); return (err[0] != null ? "ERR " + err[0] + "\n" : "") + sb;
  }
  public static void main(String[] a) throws Exception {
    String model=a[0]; long t0=System.currentTimeMillis();
    EngineConfig cfg = new EngineConfig(model, new Backend.CPU(4, null), new Backend.CPU(4, null), null, 4096, null, System.getProperty("java.io.tmpdir"));
    Engine e = new Engine(cfg); e.initialize();
    System.out.println("INIT " + (System.currentTimeMillis()-t0) + "ms");
    String sys = "你是讀取台灣收據和購物明細的助手，只依照使用者指定的格式輸出，不要寫其他文字。";
    String full = new String(Files.readAllBytes(Paths.get("rc_prompt.txt")), "UTF-8");
    String shortP = new String(Files.readAllBytes(Paths.get("rc_short.txt")), "UTF-8");
    for (String im : new String[]{"fm.png", "r.png", "px.png"}) {
      byte[] img = Files.readAllBytes(Paths.get(im));
      String ocr = new String(Files.readAllBytes(Paths.get(im + ".ocr.txt")), "UTF-8");
      String ideal = new String(Files.readAllBytes(Paths.get(im + ".ideal.txt")), "UTF-8");
      String[][] cases = {
        {"A 原本(長提示+圖)", full + "\n\n只輸出上面格式的文字行，每一行用「|」分隔，不要寫其他說明。"},
        {"B 短提示+圖", shortP},
        {"E 長提示+圖+OCR(理想)", full + "\n\n只輸出上面格式的文字行，每一行用「|」分隔，不要寫其他說明。\n\n手機文字辨識讀到的文字（字以這裡為準，圖片用來看排版）：\n" + ideal},
        {"D 短提示+圖+OCR(理想)", shortP + "\n\n手機文字辨識讀到的文字（字以這裡為準，圖片用來看排版）：\n" + ideal},
      };
      for (String[] cs : cases) { long t1=System.currentTimeMillis(); String out = run(e, sys, cs[1], img);
        System.out.println("##### " + im + " | " + cs[0] + " | " + (System.currentTimeMillis()-t1) + "ms\n" + out.trim() + "\n#####"); }
    }
    e.close();
  }
}
