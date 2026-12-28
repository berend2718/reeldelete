import SwiftUI

@main
struct RustigApp: App {
    var body: some Scene {
        WindowGroup {
            InstagramView()
                .ignoresSafeArea(.container, edges: .bottom)
        }
    }
}
