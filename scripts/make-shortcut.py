# Builds the unsigned "Save to Scullery" Shortcut with the key import question.
# Sign it on a Mac:  shortcuts sign --mode anyone --input unsigned.shortcut --output signed.shortcut, then add it in the Mac Shortcuts app and Copy iCloud Link
#
# For Instagram links the Shortcut also opens the post's embed page on the phone and sends the
# sharp cover image's link as "cover". Instagram serves that page in full to phones and home
# connections, but only a stripped page with a small, play-button cover to our server.
#
# Usage: python3 make-shortcut.py [share-endpoint] [output-file]
import plistlib, sys, uuid

ENDPOINT = sys.argv[1] if len(sys.argv) > 1 else "https://scullery.nross11.workers.dev/api/share"
OUTFILE = sys.argv[2] if len(sys.argv) > 2 else "unsigned.shortcut"
SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
OBJ = "\ufffc"  # where a variable sits inside a text field

def new(): return str(uuid.uuid4()).upper()
def att(v): return {"Value": v, "WFSerializationType": "WFTextTokenAttachment"}
def tok(a): return {"Value": {"string": OBJ, "attachmentsByRange": {"{0, 1}": a}}, "WFSerializationType": "WFTextTokenString"}
def tok_in(before, a, after): return {"Value": {"string": before + OBJ + after, "attachmentsByRange": {"{%d, 1}" % len(before): a}}, "WFSerializationType": "WFTextTokenString"}
def plain(s): return {"Value": {"string": s, "attachmentsByRange": {}}, "WFSerializationType": "WFTextTokenString"}
def out(u, name): return {"Type": "ActionOutput", "OutputUUID": u, "OutputName": name}
def var(name): return {"Type": "Variable", "VariableName": name}
def field(k, v, t=0): return {"WFItemType": t, "WFKey": plain(k), "WFValue": v}
def dictval(items): return {"Value": {"WFDictionaryFieldValueItems": items}, "WFSerializationType": "WFDictionaryFieldValue"}
def act(ident, **params): return {"WFWorkflowActionIdentifier": "is.workflow.actions." + ident, "WFWorkflowActionParameters": params}
def if_any(group, value): return act("conditional", GroupingIdentifier=group, WFControlFlowMode=0, WFCondition=100, WFInput={"Type": "Variable", "Variable": att(value)})
def end_if(group): return act("conditional", GroupingIdentifier=group, WFControlFlowMode=2, UUID=new())

U_KEY, U_BLANK, U_POSTM, U_POSTG, U_EMBURL, U_EMB, U_TXT, U_IMGM, U_IMGG, U_SEND, U_MSG = (new() for _ in range(11))
G_POST, G_IMG = new(), new()
actions = [
 act("gettext", UUID=U_KEY, WFTextActionText="KEY"),
 # Cover starts empty, so links from anywhere else work as before.
 act("gettext", UUID=U_BLANK, WFTextActionText=""),
 act("setvariable", WFVariableName="Cover", WFInput=att(out(U_BLANK, "Text"))),
 act("text.match", UUID=U_POSTM, WFMatchTextPattern=r"instagram\.com/(?:[^/?#\s]+/)?(?:p|reel|reels|tv)/([A-Za-z0-9_-]+)", WFMatchTextCaseSensitive=False, text=tok({"Type": "ExtensionInput"})),
 if_any(G_POST, out(U_POSTM, "Matches")),
   act("text.match.getgroup", UUID=U_POSTG, matches=att(out(U_POSTM, "Matches")), WFGetGroupType="Group At Index", WFGroupIndex=1),
   act("gettext", UUID=U_EMBURL, WFTextActionText=tok_in("https://www.instagram.com/p/", out(U_POSTG, "Text"), "/embed/captioned/")),
   act("downloadurl", UUID=U_EMB, WFURL=tok(out(U_EMBURL, "Text")), WFHTTPMethod="GET", ShowHeaders=True,
       WFHTTPHeaders=dictval([field("User-Agent", plain(SAFARI)), field("Accept", plain("text/html"))])),
   # Named .txt so Match Text reads the page's source. As HTML, Shortcuts renders it first,
   # which drops the tags (and hangs when run from the Mac command line).
   act("setitemname", UUID=U_TXT, WFInput=att(out(U_EMB, "Contents of URL")), WFName="embed.txt", WFDontIncludeFileExtension=False),
   act("text.match", UUID=U_IMGM, WFMatchTextPattern=r'EmbeddedMediaImage[^>]*?srcset="([^" ]+)', WFMatchTextCaseSensitive=True, text=tok(out(U_TXT, "Renamed Item"))),
   if_any(G_IMG, out(U_IMGM, "Matches")),
     act("text.match.getgroup", UUID=U_IMGG, matches=att(out(U_IMGM, "Matches")), WFGetGroupType="Group At Index", WFGroupIndex=1),
     act("setvariable", WFVariableName="Cover", WFInput=att(out(U_IMGG, "Text"))),
   end_if(G_IMG),
 end_if(G_POST),
 act("downloadurl", UUID=U_SEND, WFURL=ENDPOINT, WFHTTPMethod="POST", ShowHeaders=True,
     WFHTTPHeaders=dictval([field("Authorization", tok(out(U_KEY, "Text")))]),
     WFHTTPBodyType="JSON",
     WFJSONValues=dictval([field("text", tok({"Type": "ExtensionInput"})), field("cover", tok(var("Cover")))])),
 act("getvalueforkey", UUID=U_MSG, WFDictionaryKey="message", WFInput=att(out(U_SEND, "Contents of URL"))),
 act("notification", WFNotificationActionBody=tok(out(U_MSG, "Dictionary Value"))),
]
wf = {
 "WFWorkflowClientVersion": "2607.0.2", "WFWorkflowMinimumClientVersion": 900, "WFWorkflowMinimumClientVersionString": "900",
 "WFWorkflowIcon": {"WFWorkflowIconStartColor": 4282601983, "WFWorkflowIconGlyphNumber": 59511},
 "WFWorkflowTypes": ["ActionExtension"], "WFWorkflowHasShortcutInputVariables": True,
 "WFWorkflowInputContentItemClasses": ["WFURLContentItem", "WFStringContentItem"],
 "WFWorkflowOutputContentItemClasses": [], "WFWorkflowHasOutputFallback": False,
 "WFQuickActionSurfaces": [],
 "WFWorkflowImportQuestions": [{"ActionIndex": 0, "Category": "Parameter", "DefaultValue": "", "ParameterKey": "WFTextActionText", "Text": "Paste your Scullery key"}],
 "WFWorkflowActions": actions,
}
plistlib.dump(wf, open(OUTFILE, "wb"), fmt=plistlib.FMT_BINARY)
print("ok", OUTFILE, ENDPOINT)
