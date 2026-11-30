// measure <page.html> <width px> <script.js>: loads the page into an off-screen WKWebView (WebKit, CoreText fonts, a
// data store kept in memory only) at the given width, runs the script and prints its result. For estimating how the
// printout's parts paginate without Electron or the lock (h-kit, Session 59). Build:
//   clang -fobjc-arc -framework Cocoa -framework WebKit measure.m -o measure
#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>

@interface Probe : NSObject <WKNavigationDelegate>
@property(copy) NSString *script;
@end

@implementation Probe
- (void)webView:(WKWebView *)view didFinishNavigation:(WKNavigation *)navigation {
  // Let fonts settle, then measure.
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.4 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    [view evaluateJavaScript:self.script completionHandler:^(id result, NSError *error) {
      if (error) { fprintf(stderr, "measure: script failed: %s\n", error.description.UTF8String); exit(3); }
      printf("%s\n", [[result description] UTF8String]);
      exit(0);
    }];
  });
}
- (void)webView:(WKWebView *)view didFailNavigation:(WKNavigation *)navigation withError:(NSError *)error {
  fprintf(stderr, "measure: load failed: %s\n", error.description.UTF8String); exit(4);
}
- (void)webView:(WKWebView *)view didFailProvisionalNavigation:(WKNavigation *)navigation withError:(NSError *)error {
  fprintf(stderr, "measure: load failed: %s\n", error.description.UTF8String); exit(4);
}
@end

int main(int argc, const char **argv) {
  @autoreleasepool {
    if (argc != 4) { fprintf(stderr, "usage: measure <page.html> <width px> <script.js>\n"); return 2; }
    [NSApplication sharedApplication];
    [NSApp setActivationPolicy:NSApplicationActivationPolicyProhibited];
    NSURL *page = [NSURL fileURLWithPath:[NSString stringWithUTF8String:argv[1]]];
    double width = atof(argv[2]);
    NSString *script = [NSString stringWithContentsOfFile:[NSString stringWithUTF8String:argv[3]] encoding:NSUTF8StringEncoding error:nil];
    if (!script || width < 100) { fprintf(stderr, "measure: no script or width\n"); return 2; }
    WKWebViewConfiguration *config = [WKWebViewConfiguration new];
    config.websiteDataStore = [WKWebsiteDataStore nonPersistentDataStore];
    NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(-20000, -20000, width, 1200)
                                                   styleMask:NSWindowStyleMaskBorderless
                                                     backing:NSBackingStoreBuffered defer:NO];
    WKWebView *view = [[WKWebView alloc] initWithFrame:NSMakeRect(0, 0, width, 1200) configuration:config];
    window.contentView = view;  // never ordered front: nothing shows
    Probe *probe = [Probe new];
    probe.script = script;
    view.navigationDelegate = probe;
    [view loadFileURL:page allowingReadAccessToURL:[page URLByDeletingLastPathComponent]];
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(30 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
      fprintf(stderr, "measure: timed out\n"); exit(5);
    });
    [NSApp run];
  }
  return 0;
}
