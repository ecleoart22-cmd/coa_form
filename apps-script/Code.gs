function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('COA GAM Dynamic Forms — Editable & PDF Ready')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function saveFormSnapshotToDrive(filename, jsonContent) {
  var folderName = 'COA_GAM_Form_Drafts';
  var folders = DriveApp.getFoldersByName(folderName);
  var folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(folderName);
  var file = folder.createFile(filename || 'gam-form.json', jsonContent, MimeType.PLAIN_TEXT);
  return {
    id: file.getId(),
    url: file.getUrl(),
    name: file.getName(),
  };
}
