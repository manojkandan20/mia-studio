package expo.modules.puppetrenderer

import androidx.core.content.FileProvider

/** Own subclass so it never clashes with other libraries' FileProvider entries. */
class PuppetFileProvider : FileProvider()
