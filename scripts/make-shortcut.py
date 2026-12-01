# Builds the unsigned "Save to Scullery" Shortcut with the key import question.
# Sign it on a Mac:  shortcuts sign --mode anyone --input unsigned.shortcut --output unsigned.shortcut, then add it in the Mac Shortcuts app and Copy iCloud Link
import plistlib, uuid
U_TEXT, U_URL, U_DICT = (str(uuid.uuid4()).upper() for _ in range(3))
def tok(att): return {"Value": {"string": "￼", "attachmentsByRange": {"{0, 1}": att}}, "WFSerializationType": "WFTextTokenString"}
def plain(s): return {"Value": {"string": s, "attachmentsByRange": {}}, "WFSerializationType": "WFTextTokenString"}
def out(u, name): return {"Type": "ActionOutput", "OutputUUID": u, "OutputName": name}
def field(k, v, t=0): return {"WFItemType": t, "WFKey": plain(k), "WFValue": v}
def dictval(items): return {"Value": {"WFDictionaryFieldValueItems": items}, "WFSerializationType": "WFDictionaryFieldValue"}
actions = [
 {"WFWorkflowActionIdentifier": "is.workflow.actions.gettext", "WFWorkflowActionParameters": {"UUID": U_TEXT, "WFTextActionText": "KEY"}},
 {"WFWorkflowActionIdentifier": "is.workflow.actions.downloadurl", "WFWorkflowActionParameters": {
   "UUID": U_URL, "WFURL": "https://scullery.nross11.workers.dev/api/share", "WFHTTPMethod": "POST", "ShowHeaders": True,
   "WFHTTPHeaders": dictval([field("Authorization", tok(out(U_TEXT, "Text")))]),
   "WFHTTPBodyType": "JSON",
   "WFJSONValues": dictval([field("text", tok({"Type": "ExtensionInput"}))])}},
 {"WFWorkflowActionIdentifier": "is.workflow.actions.getvalueforkey", "WFWorkflowActionParameters": {
   "UUID": U_DICT, "WFDictionaryKey": "message", "WFInput": {"Value": out(U_URL, "Contents of URL"), "WFSerializationType": "WFTextTokenAttachment"}}},
 {"WFWorkflowActionIdentifier": "is.workflow.actions.notification", "WFWorkflowActionParameters": {
   "WFNotificationActionBody": tok(out(U_DICT, "Dictionary Value"))}},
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
plistlib.dump(wf, open("unsigned.shortcut", "wb"), fmt=plistlib.FMT_BINARY)
print("ok")
