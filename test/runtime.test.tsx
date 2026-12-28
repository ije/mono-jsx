import type { ComponentElement, RouterElement } from "../types/mono.d.ts";
import { assert, assertEquals } from "jsr:@std/assert@1.0.19";
import puppeteer from "npm:puppeteer-core@24.37.5";
import chrome from "npm:puppeteer-chromium-resolver@24.0.3";

let routeSeq = 0;
let testRoutes: Map<string, JSX.Element> = new Map();
let count = 0;

function addTestPage(page: JSX.Element, query?: string) {
  const pathname = `/test_${routeSeq++}`;
  testRoutes.set(pathname, page);
  return "http://localhost:8687" + pathname + (query ? `?${query}` : "");
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const browser = await puppeteer.launch({
  executablePath: (await chrome()).executablePath,
  args: ["--no-sandbox", "--disable-gpu", "--disable-extensions", "--disable-sync", "--disable-background-networking"],
});
const ac = new AbortController();
const sanitizeFalse = { sanitizeResources: false, sanitizeOps: false };

const components = {
  greeting: async (props: { message: string }) => {
    await sleep(20);
    return <h1>{props.message}</h1>;
  },
  count: async () => {
    await sleep(20);
    return <span>{count++}</span>;
  },
  a: async (props: { name: string }) => {
    await sleep(20);
    return <strong>{props.name.toUpperCase()}</strong>;
  },
  b: async (props: { name: string }) => {
    await sleep(20);
    return <strong>{props.name.toUpperCase()}</strong>;
  },
  c: async (props: { name: string }) => {
    await sleep(20);
    return <strong>{props.name.toUpperCase()}</strong>;
  },
};

const routes = {
  "/": () => <h1>Home</h1>,
  "/about": () => <h1>About</h1>,
  "/post/:slug": function(this: FC) {
    return <h1>Post: {this.request.params!.slug}</h1>;
  },
  "/dash": (() => {
    function Dash(this: FC) {
      const user = this.session.get<string>("user");
      if (!user) {
        return (
          <div>
            <a href="/login">Login</a>
          </div>
        );
      }
      return (
        <div>
          <h1>Welcome, {user}!</h1>
          <a href="/logout">Logout</a>
        </div>
      );
    }
    Dash.dynamic = true;
    return Dash;
  })(),
  "/login": (() => {
    function Login(this: FC) {
      this.session.set("user", "@ije");
      return <redirect to="/dash" />;
    }
    Login.dynamic = true;
    return Login;
  })(),
  "/logout": (() => {
    function Logout(this: FC) {
      this.session.destroy();
      return <redirect to="/" />;
    }
    Logout.dynamic = true;
    return Logout;
  })(),
  "/meta": (() => {
    function MetaHome(this: FC) {
      return <h1 class="meta-home">Meta Home</h1>;
    }
    MetaHome.metadata = {
      title: "Meta Home Title",
      description: "Meta home description",
    };
    return MetaHome;
  })(),
  "/meta/post/:slug": (() => {
    function MetaPost(this: FC) {
      return <h1 class="meta-post">Post: {this.request.params!.slug}</h1>;
    }
    MetaPost.getMetadata = async function(this: FC) {
      const slug = this.request.params!.slug;
      await Promise.resolve();
      return {
        title: `Post ${slug}`,
        description: `Description for ${slug}`,
      };
    };
    return MetaPost;
  })(),
  "/chat": (() => {
    function Chat(this: FC) {
      return (
        <>
          <formslot name="chat-message" />
          <form route>
            <formslot mode="insertbefore" />
            <input style={{ ":invalid": { borderColor: "red" } }} type="text" name="message" placeholder="Type Message..." />
            <input type="submit" value={"Send"} />
          </form>
        </>
      );
    }
    Chat.FormHandler = function(this: FC, data: FormData) {
      const message = data.get("message") as string | null;
      if (message === null || message.trim() === "") {
        return <invalid for="message">Message is required</invalid>;
      }
      return (
        <>
          {this.request.URL.searchParams.has("debug") && <p class="debug-message" formslot="debug-message">{message}</p>}
          <p class="chat-message" formslot="chat-message">{message}</p>
          <p class="message">{message}</p>
        </>
      );
    };
    return Chat;
  })(),
  "/form-replace": (() => {
    function FormReplace(this: FC) {
      return (
        <form route>
          <button type="submit">Send</button>
        </form>
      );
    }
    FormReplace.FormHandler = function(this: FC) {
      return <p formslot=":form">Form submitted</p>;
    };
    return FormReplace;
  })(),
  "/form-replace-router": (() => {
    function FormReplaceRouter(this: FC) {
      return (
        <form route>
          <button type="submit">Send</button>
        </form>
      );
    }
    FormReplaceRouter.FormHandler = function(this: FC) {
      return <p formslot=":router">Router replaced</p>;
    };
    return FormReplaceRouter;
  })(),
  "/form-replace-root": (() => {
    function FormReplaceRoot(this: FC) {
      return (
        <form route>
          <button type="submit">Send</button>
        </form>
      );
    }
    FormReplaceRoot.FormHandler = function(this: FC) {
      return <p formslot=":root">Root replaced</p>;
    };
    return FormReplaceRoot;
  })(),
};

Deno.test.beforeAll(async () => {
  Deno.serve({ port: 8687, onListen: () => {}, signal: ac.signal }, (request) => {
    const url = new URL(request.url);
    if (url.pathname === "/favicon.ico") {
      return new Response(null, { status: 404 });
    }

    // for htmx integration testing
    if (url.pathname === "/clicked") {
      return (
        <html>
          <h1>Clicked!</h1>
        </html>
      );
    }

    return (
      <html
        request={request}
        metadata={{
          description: "Global default description",
          sitewide: "MonoTestSite",
        }}
        app={{
          count: 0,
          themeColor: "",
        }}
        components={components}
        routes={routes}
        session={{
          cookie: {
            secret: "secret",
          },
        }}
        htmx={url.searchParams.get("htmx") ?? false}
      >
        <head>
          <title>Test</title>
          <metadata />
        </head>
        <body>
          {testRoutes.get(url.pathname) ?? (
            <router>
              <p>Page not found</p>
            </router>
          )}
        </body>
      </html>
    );
  });

  const DEBUG = 0;
  if (DEBUG) {
    // deno-lint-ignore no-inner-declarations
    function App(this: FC) {
      return (
        <>
          <header>
            <nav style={{ "& .current": { fontWeight: "bold" } }} data-active-class="current">
              <ul>
                <li>
                  <a href="/">Home</a>
                </li>
                <li>
                  <a href="/about">About</a>
                </li>
                <li>
                  <a href="/post/hello-world">Hello World</a>
                </li>
                <li>
                  <a href="/e404">E404</a>
                </li>
              </ul>
            </nav>
            <em>{this.$(() => this.app.url.href)}</em>
          </header>
          <router>
            <p>Page not found</p>
          </router>
        </>
      );
    }
    console.log(addTestPage(<App />));
    await new Promise(() => {});
  }
});

Deno.test.afterAll(async () => {
  ac.abort();
  await browser.close();
});

Deno.test("[runtime] async component", sanitizeFalse, async () => {
  const Blah = () => Promise.resolve(<h2>Building User Interfaces.</h2>);
  const Sleep = async ({ ms }: { ms: number }) => {
    await new Promise((resolve) => setTimeout(resolve, ms));
    return <slot />;
  };
  const testUrl = addTestPage(
    <div>
      <Sleep ms={100} pending={<p>Loading...</p>}>
        <h1>Welcome to mono-jsx!</h1>
        <Blah />
      </Sleep>
    </div>,
  );

  const page = await browser.newPage();
  await page.goto(testUrl);

  const div = await page.$("div");
  assert(div);
  assertEquals(await div.evaluate((el: HTMLElement) => el.childElementCount), 2);

  const p = await page.$("div > p");
  assert(!p);

  const h1 = await page.$("div > h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "Welcome to mono-jsx!");

  const h2 = await page.$("div > h2");
  assert(h2);
  assertEquals(await h2.evaluate((el: HTMLElement) => el.textContent), "Building User Interfaces.");

  await page.close();
});

Deno.test("[runtime] async generator component", sanitizeFalse, async () => {
  const words = ["Welcome", " ", "to", " ", "mono-jsx", "!"];

  async function* Words() {
    for (const word of words) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      yield <span>{word}</span>;
    }
  }

  const testUrl = addTestPage(
    <h1>
      <Words pending={<span>...</span>} />
    </h1>,
  );

  const page = await browser.newPage();
  await page.goto(testUrl);

  const h1 = await page.$("h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.childElementCount), words.length);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "Welcome to mono-jsx!");
  assert(!(await page.$("m-portal")));

  await page.close();
});

Deno.test("[runtime] signals(text)", sanitizeFalse, async () => {
  function Hello(this: FC<{ text: string }>, props: { text: string }) {
    this.text = props.text;
    return (
      <div>
        <h1>{this.text}</h1>
        <button type="button" onClick={() => this.text = "Clicked!"}>
          Click me
        </button>
      </div>
    );
  }

  const testUrl = addTestPage(<Hello text="Hello, world!" />);
  const page = await browser.newPage();
  await page.goto(testUrl);

  const h1 = await page.$("div h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "Hello, world!");

  const button = await page.$("div button");
  assert(button);
  await button.click();

  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "Clicked!");

  await page.close();
});

Deno.test("[runtime] signals(number)", sanitizeFalse, async () => {
  function Counter(this: FC<{ count: number }>, props: { initialValue: number }) {
    this.count = props.initialValue;
    return (
      <div>
        <button type="button" onClick={() => this.count--} />
        <span>{this.count}</span>
        <button type="button" onClick={() => this.count++} />
      </div>
    );
  }

  const testUrl = addTestPage(<Counter initialValue={0} />);
  const page = await browser.newPage();
  await page.goto(testUrl);

  const span = await page.$("div span");
  assert(span);
  assertEquals(await span.evaluate((el: HTMLElement) => el.textContent), "0");

  const buttons = await page.$$("div button");
  assertEquals(buttons.length, 2);

  // Click the increment button for 3 times
  for (let i = 0; i < 3; i++) {
    await buttons[1].click();
  }
  assertEquals(await span.evaluate((el: HTMLElement) => el.textContent), "3");

  // Click the decrement button for 5 times
  for (let i = 0; i < 5; i++) {
    await buttons[0].click();
  }
  assertEquals(await span.evaluate((el: HTMLElement) => el.textContent), "-2");

  await page.close();
});

Deno.test("[runtime] signals(boolean)", sanitizeFalse, async () => {
  function App(this: FC<{ disable: boolean }>) {
    this.disable = false;
    return (
      <div>
        <input disabled={this.disable} aria-disabled={this.disable} />
        <button type="button" onClick={() => this.disable = !this.disable} />
      </div>
    );
  }

  const testUrl = addTestPage(<App />);
  const page = await browser.newPage();
  await page.goto(testUrl);

  const input = await page.$("div input");
  assert(input);
  assert(!(await input.evaluate((el: HTMLInputElement) => el.hasAttribute("disabled"))));
  assertEquals(await input.evaluate((el: HTMLInputElement) => el.getAttribute("aria-disabled")), "false");

  const button = await page.$("div button");
  assert(button);
  await button.click();

  assert(await input.evaluate((el: HTMLInputElement) => el.hasAttribute("disabled")));
  assertEquals(await input.evaluate((el: HTMLInputElement) => el.getAttribute("aria-disabled")), "true");

  await button.click();

  assert(!(await input.evaluate((el: HTMLInputElement) => el.hasAttribute("disabled"))));
  assertEquals(await input.evaluate((el: HTMLInputElement) => el.getAttribute("aria-disabled")), "false");

  await page.close();
});

Deno.test("[runtime] app signals", sanitizeFalse, async () => {
  function Display(this: WithAppSignals<FC, { count: number }>, props: { bold?: boolean }) {
    if (props.bold) {
      return <strong>{this.app.count}</strong>;
    }
    return <span>{this.app.count}</span>;
  }
  function Control(this: WithAppSignals<FC, { count: number }>) {
    return (
      <>
        <button type="button" onClick={() => this.app.count--} />
        <button type="button" onClick={() => this.app.count++} />
      </>
    );
  }

  const testUrl = addTestPage(
    <div>
      <Display />
      <Display bold />
      <Control />
    </div>,
  );
  const page = await browser.newPage();
  await page.goto(testUrl);

  const span = await page.$("div span");
  const strong = await page.$("div strong");
  assert(span);
  assert(strong);
  assertEquals(await span.evaluate((el: HTMLElement) => el.textContent), "0");
  assertEquals(await strong.evaluate((el: HTMLElement) => el.textContent), "0");

  const buttons = await page.$$("div button");
  assertEquals(buttons.length, 2);

  // Click the increment button for 3 times
  for (let i = 0; i < 3; i++) {
    await buttons[1].click();
  }
  assertEquals(await span.evaluate((el: HTMLElement) => el.textContent), "3");
  assertEquals(await strong.evaluate((el: HTMLElement) => el.textContent), "3");

  // Click the decrement button for 5 times
  for (let i = 0; i < 5; i++) {
    await buttons[0].click();
  }
  assertEquals(await span.evaluate((el: HTMLElement) => el.textContent), "-2");
  assertEquals(await strong.evaluate((el: HTMLElement) => el.textContent), "-2");

  await page.close();
});

Deno.test("[runtime] computed signals", sanitizeFalse, async () => {
  function Counter(this: WithAppSignals<FC<{ count: number }>, { count: number }>) {
    this.count = 0;
    return (
      <div>
        <h1>{this.computed(() => `1+2*${this.app.count}+3*${this.count}=` + (1 + 2 * this.app.count + 3 * this.count))}</h1>
        <button class="bnt1" type="button" onClick={() => this.app.count++} />
        <button class="bnt2" type="button" onClick={() => this.count++} />
      </div>
    );
  }

  const testUrl = addTestPage(<Counter />);
  const page = await browser.newPage();
  await page.goto(testUrl);

  const h1 = await page.$("div h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.innerText), "1+2*0+3*0=1");

  const bnt1 = await page.$("div button.bnt1");
  const bnt2 = await page.$("div button.bnt2");
  assert(bnt1);
  assert(bnt2);

  await bnt1.click();
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "1+2*1+3*0=3");

  await bnt2.click();
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "1+2*1+3*1=6");

  await bnt1.click();
  await bnt2.click();
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "1+2*2+3*2=11");

  await page.close();
});

Deno.test("[runtime] computed registration order ($C before $F)", sanitizeFalse, async () => {
  function App(this: FC<{ count: number }>) {
    this.count = 0;
    return (
      <div id="runtime-order-host">
        {this.count}
        <button type="button" onClick={() => this.count++}>+</button>
      </div>
    );
  }

  const testUrl = addTestPage(<App />);
  const page = await browser.newPage();
  await page.goto(testUrl);

  const text = await page.evaluate(async () => {
    const id = 987654;
    const scope = 12345;
    const host = document.createElement("div");
    host.id = "order-case-container";
    document.body.appendChild(host);

    const marker = document.createElement("m-signal");
    marker.setAttribute("scope", String(scope));
    marker.setAttribute("computed", String(id));
    host.appendChild(marker);

    (window as any).$S(`${scope}:count`, 0);
    (window as any).$C(scope, id, [`${scope}:count`]);

    const signals = (window as any).$signals(scope);
    signals.count = 1;

    (window as any).$F(id, function(this: { count: number }) {
      return `count:${this.count}`;
    });

    signals.count = 2;
    await Promise.resolve();
    return marker.textContent;
  });

  assertEquals(text, "count:2");
  await page.close();
});

Deno.test("[runtime] computed class name", sanitizeFalse, async () => {
  function App(this: FC<{ foo: string; bar: string }>) {
    this.foo = "foo";
    this.bar = "bar";
    return (
      <div>
        <h1 class={this.computed(() => [this.foo, this.bar])} />
        <button type="button" onClick={() => this.bar = "bar2000"} />
      </div>
    );
  }

  const testUrl = addTestPage(<App />);
  const page = await browser.newPage();
  await page.goto(testUrl);

  const h1 = await page.$("div h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.className), "foo bar");

  const button = await page.$("div button");
  assert(button);
  await button.click();

  assertEquals(await h1.evaluate((el: HTMLElement) => el.className), "foo bar2000");

  await page.close();
});

Deno.test("[runtime] computed style", sanitizeFalse, async () => {
  function App(this: FC<{ color: string }>) {
    this.color = "blue";
    return (
      <div>
        <h1 style={{ color: this.color }} />
        <button type="button" onClick={() => this.color = "green"} />
      </div>
    );
  }

  const testUrl = addTestPage(<App />);
  const page = await browser.newPage();
  await page.goto(testUrl);

  const h1 = await page.$("div h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.style.color), "blue");

  const button = await page.$("div button");
  assert(button);
  await button.click();

  assertEquals(await h1.evaluate((el: HTMLElement) => el.style.color), "green");

  await page.close();
});

Deno.test("[runtime] computed nesting style", sanitizeFalse, async () => {
  function App(this: FC<{ color: string }>) {
    this.color = "blue";
    return (
      <div>
        <hgroup style={{ "& h1": { color: this.color } }}>
          <h1>Welcome to mono-jsx!</h1>
        </hgroup>
        <button type="button" onClick={() => this.color = "green"} />
      </div>
    );
  }

  const testUrl = addTestPage(<App />);
  const page = await browser.newPage();
  await page.goto(testUrl);

  const h1 = await page.$("div h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.computedStyleMap().get("color")?.toString()), "rgb(0, 0, 255)"); // blue in rgb

  const button = await page.$("div button");
  assert(button);
  await button.click();

  assertEquals(await h1.evaluate((el: HTMLElement) => el.computedStyleMap().get("color")?.toString()), "rgb(0, 128, 0)"); // green in rgb

  await page.close();
});

Deno.test("[runtime] effect", sanitizeFalse, async () => {
  function Effect(this: WithAppSignals<FC<{ count: number }>, { themeColor: string }>) {
    this.count = 0;

    this.effect(() => {
      const console = document.querySelector("#web-console")!;
      console.textContent += "Welcome to mono-jsx!\n";
      return () => {
        console.textContent += "Bye mono-jsx!\n";
      };
    });

    this.effect(() => {
      const console = document.querySelector("#web-console")!;
      console.textContent += this.count + "," + this.app.themeColor + "\n";
    });

    this.effect(() => {
      const console = document.querySelector("#web-console")!;
      const count = this.count;
      console.textContent += "count: " + count + "\n";
      return () => {
        console.textContent += "old count: " + count + "\n";
      };
    });

    return (
      <div>
        <h1>{this.count}</h1>
        <button class="add" type="button" onClick={() => this.count++}>Click Me</button>
      </div>
    );
  }

  function App(this: WithAppSignals<FC<{ show: boolean }>, { themeColor: string }>) {
    this.show = true;
    return (
      <>
        <pre id="web-console"></pre>
        <show when={this.show}>
          <Effect />
        </show>
        <div>
          <button class="toggle" type="button" onClick={() => this.show = !this.show}>Toggle</button>
        </div>
        <hr />
        <div>
          <input value={this.app.themeColor} onInput={(e) => this.app.themeColor = e.target.value} />
        </div>
      </>
    );
  }

  const testUrl = addTestPage(<App />);
  const page = await browser.newPage();
  await page.goto(testUrl);

  const log = ["Welcome to mono-jsx!", "0,", "count: 0"];
  const console = await page.$("#web-console");
  assert(console);
  assertEquals(await console.evaluate((el: Element) => el.textContent), log.join("\n") + "\n");

  const add = await page.$("button.add");
  assert(add);
  await add.click();
  log.push("1,");
  log.push("old count: 0");
  log.push("count: 1");
  assertEquals(await console.evaluate((el: Element) => el.textContent), log.join("\n") + "\n");

  const input = await page.$("input");
  assert(input);
  await input.type("blue", {});
  log.push("1,b");
  log.push("1,bl");
  log.push("1,blu");
  log.push("1,blue");
  assertEquals(await console.evaluate((el: Element) => el.textContent), log.join("\n") + "\n");
  await add.click();
  log.push("2,blue");
  log.push("old count: 1");
  log.push("count: 2");
  assertEquals(await console.evaluate((el: Element) => el.textContent), log.join("\n") + "\n");

  const toggle = await page.$("button.toggle");
  assert(toggle);
  await toggle.click();
  log.push("Bye mono-jsx!");
  log.push("old count: 2");
  assertEquals(await console.evaluate((el: Element) => el.textContent), log.join("\n") + "\n");
  await toggle.click();
  log.push("Welcome to mono-jsx!", "2,blue");
  log.push("count: 2");
  assertEquals(await console.evaluate((el: Element) => el.textContent), log.join("\n") + "\n");

  await page.close();
});

Deno.test("[runtime] $value", sanitizeFalse, async () => {
  function App(this: FC<{ value: string }>) {
    this.value = "";
    return (
      <>
        <h1>{this.value}</h1>
        <input $value={this.value} class="input1" />
        <input $value={this.value} class="input2" />
      </>
    );
  }

  const testUrl = addTestPage(<App />);
  const page = await browser.newPage();
  await page.goto(testUrl);

  const h1 = await page.$("h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "");

  const input1 = await page.$("input.input1");
  assert(input1);
  assertEquals(await input1.evaluate((el: HTMLInputElement) => el.value), "");

  const input2 = await page.$("input.input2");
  assert(input2);
  assertEquals(await input2.evaluate((el: HTMLInputElement) => el.value), "");

  await input1.type("Welcome to mono-jsx!", {});
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "Welcome to mono-jsx!");
  assertEquals(await input2.evaluate((el: HTMLInputElement) => el.value), "Welcome to mono-jsx!");

  await input2.type(" ", {});
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "Welcome to mono-jsx! ");
  assertEquals(await input1.evaluate((el: HTMLInputElement) => el.value), "Welcome to mono-jsx! ");

  await page.close();
});

Deno.test("[runtime] $checked", sanitizeFalse, async () => {
  function App(this: FC<{ checked: boolean }>) {
    this.checked = false;
    return (
      <>
        <h1>{this.$(() => this.checked ? "checked" : "unchecked")}</h1>
        <input type="checkbox" $checked={this.checked} class="input1" />
        <input type="checkbox" $checked={this.checked} class="input2" />
      </>
    );
  }

  const testUrl = addTestPage(<App />);
  const page = await browser.newPage();
  await page.goto(testUrl);

  const h1 = await page.$("h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "unchecked");

  const input1 = await page.$("input.input1");
  assert(input1);
  assertEquals(await input1.evaluate((el: HTMLInputElement) => el.checked), false);

  const input2 = await page.$("input.input2");
  assert(input2);
  assertEquals(await input2.evaluate((el: HTMLInputElement) => el.checked), false);

  await input1.click();
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "checked");
  assertEquals(await input2.evaluate((el: HTMLInputElement) => el.checked), true);

  await input2.click();
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "unchecked");
  assertEquals(await input1.evaluate((el: HTMLInputElement) => el.checked), false);

  await page.close();
});

Deno.test("[runtime] <show>", sanitizeFalse, async () => {
  function Toggle(this: FC<{ show: boolean }>) {
    this.show = false;
    return (
      <div>
        <show when={this.show}>
          <h1>Welcome to mono-jsx!</h1>
        </show>
        <button type="button" onClick={() => this.show = !this.show}>
          Show
        </button>
      </div>
    );
  }

  const testUrl = addTestPage(<Toggle />);
  const page = await browser.newPage();
  await page.goto(testUrl);

  const div = await page.$("div h1");
  assert(!div);

  const button = await page.$("div button");
  assert(button);
  await button.click();

  let h1 = await page.$("div h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "Welcome to mono-jsx!");

  await button.click();
  h1 = await page.$("div h1");
  assert(!h1);

  await page.close();
});

Deno.test("[runtime] <hidden>", sanitizeFalse, async () => {
  function Hidden(this: FC<{ hidden: boolean }>) {
    this.hidden = true;
    return (
      <div>
        <hidden when={this.hidden}>
          <h1>Welcome to mono-jsx!</h1>
        </hidden>
        <button type="button" onClick={() => this.hidden = !this.hidden}>
          Show
        </button>
      </div>
    );
  }

  const testUrl = addTestPage(<Hidden />);
  const page = await browser.newPage();
  await page.goto(testUrl);

  const div = await page.$("div h1");
  assert(!div);

  const button = await page.$("div button");
  assert(button);
  await button.click();

  let h1 = await page.$("div h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "Welcome to mono-jsx!");

  await button.click();
  h1 = await page.$("div h1");
  assert(!h1);

  await page.close();
});

Deno.test("[runtime] <switch>", sanitizeFalse, async () => {
  function Switch(this: FC<{ lang: string }>) {
    this.lang = "emoji";
    return (
      <div>
        <switch value={this.lang}>
          <h1 slot="en">Hello, world!</h1>
          <h1 slot="zh">你好，世界！</h1>
          <h1>✋🌎❗️</h1>
        </switch>
        <button type="button" onClick={() => this.lang = "en"}>
          English
        </button>
        <button type="button" onClick={() => this.lang = "zh"}>
          中
        </button>
        <button type="button" onClick={() => this.lang = "emoji"}>
          emoji
        </button>
      </div>
    );
  }

  const testUrl = addTestPage(<Switch />);
  const page = await browser.newPage();
  await page.goto(testUrl);

  assertEquals((await page.$$("div h1")).length, 1);

  let h1 = await page.$("div h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "✋🌎❗️");

  const buttons = await page.$$("div button");
  assertEquals(buttons.length, 3);

  await buttons[0].click();
  h1 = await page.$("div h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "Hello, world!");

  await buttons[1].click();
  h1 = await page.$("div h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "你好，世界！");

  await buttons[2].click();
  h1 = await page.$("div h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "✋🌎❗️");

  await page.close();
});

Deno.test("[runtime] <component>", sanitizeFalse, async () => {
  function App(this: FC<{ show: boolean }>) {
    this.show = false;
    return (
      <div>
        <component name="greeting" props={{ message: "Hello, world" }} pending={<p>loading...</p>} />
      </div>
    );
  }

  const testUrl = addTestPage(<App />);
  const page = await browser.newPage();
  await page.goto(testUrl);
  await page.waitForNetworkIdle();

  const h1 = await page.$("h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "Hello, world");

  await page.close();
});

Deno.test("[runtime] <component is>", sanitizeFalse, async () => {
  function Greeting(props: { message: string }) {
    return <h1>{props.message}!</h1>;
  }

  function App(this: FC<{ show: boolean }>) {
    this.show = false;
    return (
      <div>
        <component is={Greeting} props={{ message: "Hello, world" }} pending={<p>loading...</p>} />
      </div>
    );
  }

  const testUrl = addTestPage(<App />);
  const page = await browser.newPage();
  await page.goto(testUrl);
  await page.waitForNetworkIdle();

  const h1 = await page.$("h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "Hello, world!");

  await page.close();
});

Deno.test("[runtime] <component> controled by <toggle>", sanitizeFalse, async () => {
  function App(this: FC<{ show: boolean }>) {
    this.show = false;
    return (
      <div>
        <show when={this.show}>
          <component name="greeting" props={{ message: "Hello, world" }} pending={<p>loading...</p>} />
        </show>
        <button type="button" onClick={() => this.show = !this.show}>Show</button>
      </div>
    );
  }

  const testUrl = addTestPage(<App />);
  const page = await browser.newPage();
  await page.goto(testUrl);

  let h1 = await page.$("h1");
  assert(!h1);

  const button = await page.$("div button");
  assert(button);
  await button.click();
  await page.waitForNetworkIdle();
  h1 = await page.$("h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "Hello, world");

  await button.click();
  h1 = await page.$("h1");
  assert(!h1);

  await page.close();
});

Deno.test("[runtime] <component> with signal name/props", sanitizeFalse, async () => {
  function App(this: FC<{ tab: "a" | "b" | "c" }>) {
    this.tab = "a";
    return (
      <div>
        <component name={this.tab} props={{ name: this.tab }} pending={<span>loading...</span>} />
        <select value={this.tab} onChange={(e) => this.tab = e.target.value as "c" | "b" | "a"}>
          <option value="a">A</option>
          <option value="b">B</option>
          <option value="c">C</option>
        </select>
      </div>
    );
  }

  const testUrl = addTestPage(<App />);
  const page = await browser.newPage();
  await page.goto(testUrl);

  await page.waitForNetworkIdle();
  let strong = await page.$("div strong");
  assert(strong);
  assertEquals(await strong.evaluate((el: HTMLElement) => el.textContent), "A");

  const select = await page.$("div select");
  assert(select);

  await select.select("b");
  await page.waitForNetworkIdle();
  strong = await page.$("div strong");
  assert(strong);
  assertEquals(await strong.evaluate((el: HTMLElement) => el.textContent), "B");

  await select.select("c");
  await page.waitForNetworkIdle();
  strong = await page.$("div strong");
  assert(strong);
  assertEquals(await strong.evaluate((el: HTMLElement) => el.textContent), "C");

  await select.select("a");
  await page.waitForNetworkIdle();
  strong = await page.$("div strong");
  assert(strong);
  assertEquals(await strong.evaluate((el: HTMLElement) => el.textContent), "A");

  await page.close();
});

Deno.test("[runtime] <component> ref", sanitizeFalse, async () => {
  function App(this: WithRefs<FC, { comp: ComponentElement }>) {
    return (
      <div>
        <component name="count" props={{}} ref={this.refs.comp} pending={<p>loading...</p>} />
        <button class="refresh" type="button" onClick={() => this.refs.comp.refresh()} />
        <button
          class="greet"
          type="button"
          onClick={() => {
            this.refs.comp.name = "greeting";
            this.refs.comp.props = { message: "Hello, world!" };
          }}
        />
      </div>
    );
  }

  const testUrl = addTestPage(<App />);
  const page = await browser.newPage();
  await page.goto(testUrl);

  await page.waitForNetworkIdle();
  const span = await page.$("div span");
  assert(span);
  assertEquals(await span.evaluate((el: HTMLElement) => el.textContent), "0");

  const refreshButton = await page.$("div button.refresh");
  assert(refreshButton);
  await refreshButton.click();
  await page.waitForNetworkIdle();

  const refreshedSpan = await page.$("div span");
  assert(refreshedSpan);
  assertEquals(await refreshedSpan.evaluate((el: HTMLElement) => el.textContent), "1");

  const greetButton = await page.$("div button.greet");
  assert(greetButton);
  await greetButton.click();
  await page.waitForNetworkIdle();

  const removedSpan = await page.$("div span");
  assert(!removedSpan);

  const h1 = await page.$("div h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "Hello, world!");

  await page.close();
});

Deno.test("[runtime] <router>", sanitizeFalse, async () => {
  function App(this: FC) {
    return (
      <>
        <header>
          <nav style={{ "& .current": { fontWeight: "bold" } }} data-active-class="current">
            <ul>
              <li>
                <a href="/">Home</a>
              </li>
              <li>
                <a href="/about">About</a>
              </li>
              <li>
                <a href="/post/hello-world">Hello World</a>
              </li>
              <li>
                <a href="/e404">E404</a>
              </li>
            </ul>
          </nav>
          <em>{this.$(() => this.app.url.href)}</em>
        </header>
        <router>
          <p>Page not found</p>
        </router>
      </>
    );
  }

  const testUrl = addTestPage(<App />);
  const page = await browser.newPage();
  await page.goto(testUrl);

  let p = await page.$("p");
  assert(p);
  assertEquals(await p.evaluate((el: HTMLElement) => el.textContent), "Page not found");

  let link = await page.$("nav a[href='/']");
  assert(link);
  await link.click();
  await page.waitForNetworkIdle();
  assert(await link.evaluate((el: HTMLAnchorElement) => el.classList.contains("current")));

  p = await page.$("p");
  assert(!p);

  let h1 = await page.$("h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "Home");

  let em = await page.$("em");
  assert(em);
  assertEquals(await em.evaluate((el: HTMLElement) => el.textContent), "http://localhost:8687/");

  link = await page.$("nav a[href='/about']");
  assert(link);
  await link.click();
  await page.waitForNetworkIdle();
  assert(await link.evaluate((el: HTMLAnchorElement) => el.classList.contains("current")));

  h1 = await page.$("h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "About");

  em = await page.$("em");
  assert(em);
  assertEquals(await em.evaluate((el: HTMLElement) => el.textContent), "http://localhost:8687/about");

  link = await page.$("nav a[href='/post/hello-world']");
  assert(link);
  await link.click();
  await page.waitForNetworkIdle();
  assert(await link.evaluate((el: HTMLAnchorElement) => el.classList.contains("current")));

  h1 = await page.$("h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "Post: hello-world");

  em = await page.$("em");
  assert(em);
  assertEquals(await em.evaluate((el: HTMLElement) => el.textContent), "http://localhost:8687/post/hello-world");

  link = await page.$("nav a[href='/e404']");
  assert(link);
  await link.click();
  await page.waitForNetworkIdle();
  assert(await link.evaluate((el: HTMLAnchorElement) => el.classList.contains("current")));

  h1 = await page.$("h1");
  assert(!h1);

  p = await page.$("p");
  assert(p);
  assertEquals(await p.evaluate((el: HTMLElement) => el.textContent), "Page not found");

  em = await page.$("em");
  assert(em);
  assertEquals(await em.evaluate((el: HTMLElement) => el.textContent), "http://localhost:8687/e404");

  await page.close();
});

Deno.test("[runtime] route metadata and getMetadata", sanitizeFalse, async () => {
  const page = await browser.newPage();

  const titleTexts = () => page.evaluate(() => [...document.querySelectorAll("title")].map((t) => t.textContent));

  await page.goto("http://localhost:8687/meta");
  assertEquals(await titleTexts(), ["Test", "Meta Home Title"]);
  const metaHomeDesc = await page.$eval('meta[name="description"]', (el: HTMLMetaElement) => el.content);
  assertEquals(metaHomeDesc, "Meta home description");
  const h1Home = await page.$("h1.meta-home");
  assert(h1Home);
  assertEquals(await h1Home.evaluate((el: HTMLElement) => el.textContent), "Meta Home");

  await page.goto("http://localhost:8687/meta/post/hello-world");
  assertEquals(await titleTexts(), ["Test", "Post hello-world"]);
  const metaPostDesc = await page.$eval('meta[name="description"]', (el: HTMLMetaElement) => el.content);
  assertEquals(metaPostDesc, "Description for hello-world");
  const h1Post = await page.$("h1.meta-post");
  assert(h1Post);
  assertEquals(await h1Post.evaluate((el: HTMLElement) => el.textContent), "Post: hello-world");

  await page.close();
});

Deno.test("[runtime] global metadata and merge with route", sanitizeFalse, async () => {
  const page = await browser.newPage();

  await page.goto("http://localhost:8687/about");
  assertEquals(
    await page.$eval('meta[name="description"]', (el: HTMLMetaElement) => el.content),
    "Global default description",
  );
  assertEquals(
    await page.$eval('meta[name="sitewide"]', (el: HTMLMetaElement) => el.content),
    "MonoTestSite",
  );

  await page.goto("http://localhost:8687/meta");
  assertEquals(
    await page.$eval('meta[name="description"]', (el: HTMLMetaElement) => el.content),
    "Meta home description",
  );
  assertEquals(
    await page.$eval('meta[name="sitewide"]', (el: HTMLMetaElement) => el.content),
    "MonoTestSite",
  );

  await page.close();
});

Deno.test("[runtime] default metadata (viewport)", sanitizeFalse, async () => {
  const page = await browser.newPage();
  await page.goto("http://localhost:8687/about");
  assertEquals(
    await page.$eval("meta[charset]", (el: HTMLMetaElement) => el.getAttribute("charset")),
    "utf-8",
  );
  assertEquals(
    await page.$eval('meta[name="viewport"]', (el: HTMLMetaElement) => el.content),
    "width=device-width, initial-scale=1.0",
  );
  await page.close();
});

Deno.test("[runtime] <router> navigate(href, options)", sanitizeFalse, async () => {
  function App(this: WithRefs<FC, { router: RouterElement }>) {
    return (
      <>
        <header>
          <button
            type="button"
            class="nav-about"
            onClick={() => void this.refs.router.navigate("/about", { replace: false, refresh: false })}
          >
            About
          </button>
          <button type="button" class="nav-home-push" onClick={() => void this.refs.router.navigate("/", { replace: false })}>
            Home push
          </button>
          <button
            type="button"
            class="nav-about-replace"
            onClick={() => void this.refs.router.navigate("/about", { replace: true })}
          >
            About replace
          </button>
          <button
            type="button"
            class="nav-about-refresh"
            onClick={() => void this.refs.router.navigate("/about", { replace: false, refresh: true })}
          >
            About refresh
          </button>
          <em>{this.$(() => this.app.url.href)}</em>
        </header>
        <router ref={this.refs.router}>
          <p>Page not found</p>
        </router>
      </>
    );
  }

  const routeRequests: string[] = [];
  const testUrl = addTestPage(<App />);
  const page = await browser.newPage();
  page.on("request", (request) => {
    if (request.headers()["x-route"] === "true") {
      routeRequests.push(request.url());
    }
  });

  await page.goto(testUrl);

  let p = await page.$("m-router p");
  assert(p);
  assertEquals(await p.evaluate((el: HTMLElement) => el.textContent), "Page not found");

  const aboutBtn = await page.$("button.nav-about");
  assert(aboutBtn);
  await aboutBtn.click();
  await page.waitForNetworkIdle();

  let h1 = await page.$("h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "About");

  let em = await page.$("em");
  assert(em);
  assertEquals(await em.evaluate((el: HTMLElement) => el.textContent), "http://localhost:8687/about");
  assertEquals(routeRequests, ["http://localhost:8687/about"]);

  routeRequests.length = 0;
  await page.goto(testUrl);

  const homePushBtn = await page.$("button.nav-home-push");
  assert(homePushBtn);
  await homePushBtn.click();
  await page.waitForNetworkIdle();

  h1 = await page.$("h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "Home");

  const aboutReplaceBtn = await page.$("button.nav-about-replace");
  assert(aboutReplaceBtn);
  await aboutReplaceBtn.click();
  await page.waitForNetworkIdle();

  h1 = await page.$("h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "About");
  assertEquals(routeRequests, ["http://localhost:8687/", "http://localhost:8687/about"]);

  await page.goBack();
  await page.waitForNetworkIdle();

  p = await page.$("m-router p");
  assert(p);
  assertEquals(await p.evaluate((el: HTMLElement) => el.textContent), "Page not found");

  routeRequests.length = 0;
  await page.goto(testUrl);

  const aboutForCache = await page.$("button.nav-about");
  assert(aboutForCache);
  await aboutForCache.click();
  await page.waitForNetworkIdle();

  const homeForCache = await page.$("button.nav-home-push");
  assert(homeForCache);
  await homeForCache.click();
  await page.waitForNetworkIdle();
  assertEquals(routeRequests, ["http://localhost:8687/about", "http://localhost:8687/"]);

  await aboutForCache.click();
  await page.waitForNetworkIdle();
  assertEquals(routeRequests, ["http://localhost:8687/about", "http://localhost:8687/"]);

  await homeForCache.click();
  await page.waitForNetworkIdle();
  assertEquals(routeRequests, ["http://localhost:8687/about", "http://localhost:8687/"]);

  const aboutRefreshBtn = await page.$("button.nav-about-refresh");
  assert(aboutRefreshBtn);
  await aboutRefreshBtn.click();
  await page.waitForNetworkIdle();

  h1 = await page.$("h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "About");
  assertEquals(routeRequests, [
    "http://localhost:8687/about",
    "http://localhost:8687/",
    "http://localhost:8687/about",
  ]);

  await page.close();
});

Deno.test("[runtime] <router> ignores hash-only history changes", sanitizeFalse, async () => {
  function App(this: FC) {
    return (
      <>
        <header>
          <nav>
            <a href="/about">About</a>
            <a href="#section1">Section 1</a>
          </nav>
          <em>{this.$(() => this.app.url.href)}</em>
        </header>
        <router>
          <p>Page not found</p>
        </router>
        <div style={{ height: "100vh" }} />
        <section id="section1">
          <h2>Section 1</h2>
        </section>
      </>
    );
  }

  const routeRequests: string[] = [];
  const testUrl = addTestPage(<App />);
  const page = await browser.newPage();
  page.on("request", (request) => {
    if (request.headers()["x-route"] === "true") {
      routeRequests.push(request.url());
    }
  });

  await page.goto(testUrl);

  let link = await page.$("nav a[href='/about']");
  assert(link);
  await link.click();
  await page.waitForNetworkIdle();

  let h1 = await page.$("h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "About");
  assertEquals(routeRequests, ["http://localhost:8687/about"]);

  link = await page.$("nav a[href='#section1']");
  assert(link);
  await link.click();
  await page.waitForFunction(() => location.hash === "#section1");
  await sleep(50);

  assertEquals(routeRequests, ["http://localhost:8687/about"]);
  h1 = await page.$("h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "About");

  await page.goBack();
  await page.waitForFunction(() => location.pathname === "/about" && location.hash === "");
  await sleep(50);

  assertEquals(routeRequests, ["http://localhost:8687/about"]);
  h1 = await page.$("h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "About");

  await page.goForward();
  await page.waitForFunction(() => location.pathname === "/about" && location.hash === "#section1");
  await sleep(50);

  assertEquals(routeRequests, ["http://localhost:8687/about"]);
  h1 = await page.$("h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "About");

  const em = await page.$("em");
  assert(em);
  assertEquals(await em.evaluate((el: HTMLElement) => el.textContent), "http://localhost:8687/about");

  await page.close();
});

Deno.test("[runtime] route form", sanitizeFalse, async () => {
  const testUrl = addTestPage(
    <>
      <nav>
        <a href="/chat">Chat</a>
      </nav>
      <router>
        <p>Page not found</p>
      </router>
    </>,
  );

  const page = await browser.newPage();
  await page.goto(testUrl);

  let p = await page.$("p");
  assert(p);
  assertEquals(await p.evaluate((el: HTMLElement) => el.textContent), "Page not found");

  const link = await page.$("nav a");
  assert(link);
  await link.click();
  await page.waitForNetworkIdle();

  const form = await page.$("form");
  assert(form);

  const input = await form.$("input[type='text']");
  assert(input);
  const submit = await form.$("input[type='submit']");
  assert(submit);
  await input.type(" ");
  await submit.evaluate((el: HTMLInputElement) => el.click());
  await page.waitForNetworkIdle();

  p = await page.$("p.message");
  assert(!p);

  p = await page.$("p.chat-message");
  assert(!p);

  assertEquals(await input.evaluate((el: HTMLInputElement) => el.validationMessage), "Message is required");
  await input.type("Hello");
  assertEquals(await input.evaluate((el: HTMLInputElement) => el.validationMessage), "");
  await submit.evaluate((el: HTMLInputElement) => el.click());
  await page.waitForNetworkIdle();

  p = await page.$("p.message");
  assert(p);
  assertEquals(await p.evaluate((el: HTMLElement) => el.textContent), " Hello");

  p = await page.$("p.chat-message");
  assert(p);
  assertEquals(await p.evaluate((el: HTMLElement) => el.textContent), " Hello");

  // input should be reset
  assertEquals(await input.evaluate((el: HTMLInputElement) => el.value), "");

  await input.type(", world!");
  await submit.evaluate((el: HTMLInputElement) => el.click());
  await page.waitForNetworkIdle();

  const list = await page.$$("p.message");
  assertEquals(list.length, 2);
  assertEquals(await list[0].evaluate((el: HTMLElement) => el.textContent), " Hello");
  assertEquals(await list[1].evaluate((el: HTMLElement) => el.textContent), ", world!");

  p = await page.$("p.chat-message");
  assert(p);
  assertEquals(await p.evaluate((el: HTMLElement) => el.textContent), ", world!");

  await page.close();
});

Deno.test("[runtime] route form submitting class", sanitizeFalse, async () => {
  const testUrl = addTestPage(
    <>
      <nav>
        <a href="/chat">Chat</a>
      </nav>
      <router>
        <p>Page not found</p>
      </router>
    </>,
  );

  const page = await browser.newPage();
  await page.goto(testUrl);

  const link = await page.$("nav a");
  assert(link);
  await link.click();
  await page.waitForNetworkIdle();

  await page.evaluate(() => {
    const fetch_ = fetch.bind(globalThis);
    globalThis.fetch = async (...args) => {
      await new Promise(resolve => setTimeout(resolve, 100));
      return fetch_(...args);
    };
  });

  const form = await page.$("form");
  assert(form);
  const input = await form.$("input[type='text']");
  assert(input);
  const submit = await form.$("input[type='submit']");
  assert(submit);

  await input.type("hello");
  await submit.evaluate((el: HTMLInputElement) => el.click());

  await page.waitForFunction(() => document.querySelector("form")?.classList.contains("submitting"));
  assert(await form.evaluate((el: HTMLFormElement) => el.classList.contains("submitting")));

  await page.waitForNetworkIdle();
  assert(!(await form.evaluate((el: HTMLFormElement) => el.classList.contains("submitting"))));

  await page.close();
});

Deno.test("[runtime] route formslot :form", sanitizeFalse, async () => {
  const testUrl = addTestPage(
    <>
      <nav>
        <a href="/form-replace">Form Replace</a>
      </nav>
      <router>
        <p>Page not found</p>
      </router>
    </>,
  );
  const page = await browser.newPage();
  await page.goto(testUrl);

  const link = await page.$("nav a");
  assert(link);
  await link.click();
  await page.waitForNetworkIdle();

  let form = await page.$("form");
  assert(form);
  const submit = await form.$("button[type='submit']");
  assert(submit);
  await submit.click();
  await page.waitForNetworkIdle();

  form = await page.$("form");
  assert(!form);

  const message = await page.$("p");
  assert(message);
  assertEquals(await message.evaluate((el: HTMLElement) => el.textContent), "Form submitted");

  await page.close();
});

Deno.test("[runtime] route formslot :router", sanitizeFalse, async () => {
  const testUrl = addTestPage(
    <>
      <nav>
        <a href="/form-replace-router">Form Replace Router</a>
      </nav>
      <router>
        <p>Page not found</p>
      </router>
    </>,
  );
  const page = await browser.newPage();
  await page.goto(testUrl);

  const link = await page.$("nav a");
  assert(link);
  await link.click();
  await page.waitForNetworkIdle();

  let form = await page.$("form");
  assert(form);
  const submit = await form.$("button[type='submit']");
  assert(submit);
  await submit.click();
  await page.waitForNetworkIdle();

  form = await page.$("form");
  assert(!form);

  const message = await page.$("m-router p");
  assert(message);
  assertEquals(await message.evaluate((el: HTMLElement) => el.textContent), "Router replaced");

  await page.close();
});

Deno.test("[runtime] route formslot :root", sanitizeFalse, async () => {
  const testUrl = addTestPage(
    <>
      <header id="sticky-header">Header</header>
      <nav>
        <a href="/form-replace-root">Form Replace Root</a>
      </nav>
      <router>
        <p>Page not found</p>
      </router>
    </>,
  );
  const page = await browser.newPage();
  await page.goto(testUrl);

  const link = await page.$("nav a");
  assert(link);
  await link.click();
  await page.waitForNetworkIdle();

  const form = await page.$("form");
  assert(form);
  const submit = await form.$("button[type='submit']");
  assert(submit);
  await submit.click();
  await page.waitForNetworkIdle();

  const header = await page.$("#sticky-header");
  assert(!header);
  const nav = await page.$("nav");
  assert(!nav);
  const router = await page.$("m-router");
  assert(!router);

  const message = await page.$("body > p");
  assert(message);
  assertEquals(await message.evaluate((el: HTMLElement) => el.textContent), "Root replaced");

  await page.close();
});

Deno.test("[runtime] route form custom submitting class", sanitizeFalse, async () => {
  function Contact(this: FC) {
    return (
      <form route data-submitting-class="sending">
        <input type="text" name="message" placeholder="Type Message..." />
        <input type="submit" value={"Send"} />
        <formslot />
      </form>
    );
  }
  Contact.FormHandler = function(this: FC, data: FormData) {
    return <p class="message">{data.get("message") as string}</p>;
  };

  const testUrl = addTestPage(<Contact />);
  const page = await browser.newPage();
  await page.goto(testUrl);

  await page.evaluate(() => {
    const fetch_ = fetch.bind(globalThis);
    globalThis.fetch = async (...args) => {
      await new Promise(resolve => setTimeout(resolve, 100));
      return fetch_(...args);
    };
  });

  const form = await page.$("form");
  assert(form);
  const input = await form.$("input[type='text']");
  assert(input);
  const submit = await form.$("input[type='submit']");
  assert(submit);

  await input.type("Hello");
  await submit.evaluate((el: HTMLInputElement) => el.click());

  await page.waitForFunction(() => document.querySelector("form")?.classList.contains("sending"));
  assert(await form.evaluate((el: HTMLFormElement) => el.classList.contains("sending")));
  assert(!(await form.evaluate((el: HTMLFormElement) => el.classList.contains("submitting"))));

  await page.waitForNetworkIdle();
  assert(!(await form.evaluate((el: HTMLFormElement) => el.classList.contains("sending"))));

  await page.close();
});

Deno.test("[runtime] <formslot> with `onUpdate` callback", sanitizeFalse, async () => {
  function App(this: FC<{ message: string }>) {
    this.message = "";
    return (
      <>
        <nav>
          <a href="/chat?debug=true">Chat</a>
        </nav>
        <p class="debug">debug: {this.message}</p>
        <formslot
          name="debug-message"
          hidden
          onUpdate={(evt) => {
            this.message = evt.target.textContent;
          }}
        />
        <router>
          <p>Page not found</p>
        </router>
      </>
    );
  }

  const testUrl = addTestPage(<App />);
  const page = await browser.newPage();
  await page.goto(testUrl);

  const link = await page.$("nav a");
  assert(link);
  await link.click();
  await page.waitForNetworkIdle();

  const form = await page.$("form");
  assert(form);

  const input = await form.$("input[type='text']");
  assert(input);
  const submit = await form.$("input[type='submit']");
  assert(submit);
  await input.type("Hello world!");
  await submit.evaluate((el: HTMLInputElement) => el.click());
  await page.waitForNetworkIdle();

  const p = await page.$("p.debug");
  assert(p);
  assertEquals(await p.evaluate((el: HTMLElement) => el.textContent), "debug: Hello world!");

  await page.close();
});

Deno.test("[runtime] <form> action callback", sanitizeFalse, async () => {
  const testUrl = addTestPage(
    <>
      <p></p>
      <form
        action={(data) => {
          const p = document.querySelector("p")!;
          p.textContent = data.get("name")! as string;
        }}
      >
        <input type="hidden" name="name" value="Welcome to mono-jsx!" />
        <button type="submit">Submit</button>
      </form>
    </>,
  );

  const page = await browser.newPage();
  await page.goto(testUrl);

  const p = await page.$("p");
  assert(p);
  assertEquals(await p.evaluate((el: HTMLElement) => el.textContent), "");

  const button = await page.$("button");
  assert(button);
  await button.click();

  assertEquals(await p.evaluate((el: HTMLElement) => el.textContent), "Welcome to mono-jsx!");

  await page.close();
});

Deno.test("[runtime] refs", sanitizeFalse, async (t) => {
  await t.step("without types", async () => {
    function App(this: FC) {
      this.effect(() => {
        this.app.refs.h1.textContent = "Welcome to mono-jsx!";
        this.refs.h2.textContent = "Building User Interfaces.";
      });
      return (
        <hgroup>
          <h1 ref={this.app.refs.h1} />;
          <h2 ref={this.refs.h2} />;
        </hgroup>
      );
    }
    const testUrl = addTestPage(<App />);

    const page = await browser.newPage();
    await page.goto(testUrl);

    const h1 = await page.$("h1");
    assert(h1);
    assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "Welcome to mono-jsx!");

    const h2 = await page.$("h2");
    assert(h2);
    assertEquals(await h2.evaluate((el: HTMLElement) => el.textContent), "Building User Interfaces.");

    await page.close();
  });

  await t.step("with types", async () => {
    function App(this: WithAppSignals<WithRefs<FC, { h2?: HTMLHeadingElement }>, {}, { h1?: HTMLHeadingElement }>) {
      this.effect(() => {
        this.app.refs.h1!.textContent = "Welcome to mono-jsx!";
        this.refs.h2!.textContent = "Building User Interfaces.";
      });
      return (
        <hgroup>
          <h1 ref={this.app.refs.h1} />;
          <h2 ref={this.refs.h2} />;
        </hgroup>
      );
    }
    const testUrl = addTestPage(<App />);

    const page = await browser.newPage();
    await page.goto(testUrl);

    const h1 = await page.$("h1");
    assert(h1);
    assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "Welcome to mono-jsx!");

    const h2 = await page.$("h2");
    assert(h2);
    assertEquals(await h2.evaluate((el: HTMLElement) => el.textContent), "Building User Interfaces.");

    await page.close();
  });
});

Deno.test("[runtime] ref callback", sanitizeFalse, async () => {
  function App(this: FC) {
    return (
      <div
        ref={(el) => {
          el.innerHTML = "<h1>Welcome to mono-jsx!</h1>";
        }}
      />
    );
  }
  const testUrl = addTestPage(<App />);

  const page = await browser.newPage();
  await page.goto(testUrl);

  const div = await page.$("div");
  assert(div);
  assertEquals(await div.evaluate((el: HTMLElement) => el.innerHTML), "<h1>Welcome to mono-jsx!</h1>");

  await page.close();
});

Deno.test("[runtime] set session cookie", sanitizeFalse, async () => {
  function Login(this: FC) {
    this.session.set("user", "@ije");
    return <p>Logged in</p>;
  }

  function Logout(this: FC) {
    this.session.destroy();
    return <p>Logged out</p>;
  }

  const loginPageUrl = addTestPage(<Login />);
  const logoutPageUrl = addTestPage(<Logout />);

  function App(this: FC) {
    const user = this.session.get<string>("user");
    if (user) {
      return (
        <div>
          <h1>Welcome, {user}!</h1>
          <a href={logoutPageUrl}>Logout</a>
        </div>
      );
    }
    return (
      <div>
        <a href={loginPageUrl}>Login</a>
      </div>
    );
  }
  const testUrl = addTestPage(<App />);
  const page = await browser.newPage();
  await page.goto(testUrl);

  let a = await page.$("div > a");
  assert(a);
  assertEquals(await a.evaluate((el: HTMLElement) => el.textContent), "Login");
  assertEquals(await a.evaluate((el: HTMLElement) => el.getAttribute("href")), loginPageUrl);
  await a.click();
  await page.waitForNetworkIdle();

  let p = await page.$("p");
  assert(p);
  assertEquals(await p.evaluate((el: HTMLElement) => el.textContent), "Logged in");

  await page.goto(testUrl);

  let h1 = await page.$("div > h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "Welcome, @ije!");

  a = await page.$("div > a");
  assert(a);
  assertEquals(await a.evaluate((el: HTMLElement) => el.textContent), "Logout");
  assertEquals(await a.evaluate((el: HTMLElement) => el.getAttribute("href")), logoutPageUrl);
  await a.click();
  await page.waitForNetworkIdle();

  p = await page.$("p");
  assert(p);
  assertEquals(await p.evaluate((el: HTMLElement) => el.textContent), "Logged out");

  await page.goto(testUrl);

  a = await page.$("div > a");
  assert(a);
  assertEquals(await a.evaluate((el: HTMLElement) => el.textContent), "Login");
  assertEquals(await a.evaluate((el: HTMLElement) => el.getAttribute("href")), loginPageUrl);

  await page.close();
});

Deno.test("[runtime] set session cookie (SPA)", sanitizeFalse, async () => {
  function App(this: FC) {
    return (
      <router>
        <a href="/dash">Dashboard</a>
      </router>
    );
  }
  const testUrl = addTestPage(<App />);
  const page = await browser.newPage();
  await page.goto(testUrl);

  let a = await page.$("a");
  assert(a);
  assertEquals(await a.evaluate((el: HTMLElement) => el.textContent), "Dashboard");
  assertEquals(await a.evaluate((el: HTMLElement) => el.getAttribute("href")), "/dash");
  await a.click();
  await page.waitForNetworkIdle();

  a = await page.$("a");
  assert(a);
  assertEquals(await a.evaluate((el: HTMLElement) => el.textContent), "Login");
  assertEquals(await a.evaluate((el: HTMLElement) => el.getAttribute("href")), "/login");
  await a.click();
  await page.waitForNetworkIdle();

  let h1 = await page.$("h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "Welcome, @ije!");

  a = await page.$("a");
  assert(a);
  assertEquals(await a.evaluate((el: HTMLElement) => el.textContent), "Logout");
  assertEquals(await a.evaluate((el: HTMLElement) => el.getAttribute("href")), "/logout");
  await a.click();
  await page.waitForNetworkIdle();

  h1 = await page.$("h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "Home");

  await page.close();
});

Deno.test("[runtime] htmx integration", { ...sanitizeFalse, ignore: false }, async () => {
  const testUrl = addTestPage(
    <button type="button" hx-post="/clicked" hx-swap="outerHTML">
      Click Me
    </button>,
    "htmx=2.0.4",
  );

  const page = await browser.newPage();
  await page.goto(testUrl);
  await page.waitForNetworkIdle();

  let button = await page.$("button");
  assert(button);
  assertEquals(await button.evaluate((el: HTMLElement) => el.textContent), "Click Me");
  await button.click();
  await page.waitForNetworkIdle();

  button = await page.$("button");
  assert(!button);
  const h1 = await page.$("h1");
  assert(h1);
  assertEquals(await h1.evaluate((el: HTMLElement) => el.textContent), "Clicked!");

  await page.close();
});
