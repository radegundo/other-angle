import com.android.apksig.ApkVerifier;
import java.io.File;
import java.security.cert.X509Certificate;

// Run with a JDK and the apksig jar from the Android Gradle plugin.
public class VerifyApk {
    public static void main(String[] args) throws Exception {
        if (args.length != 2) throw new IllegalArgumentException("Supply both debug APKs");
        X509Certificate signer = null;
        for (String path : args) {
            var result = new ApkVerifier.Builder(new File(path)).build().verify();
            if (!result.isVerified() || !result.isVerifiedUsingV2Scheme()
                    || result.getSignerCertificates().size() != 1) {
                throw new IllegalStateException("APK verification failed");
            }
            var certificate = result.getSignerCertificates().get(0);
            if (signer != null && !signer.equals(certificate)) {
                throw new IllegalStateException("Instrumentation signer differs from app signer");
            }
            signer = certificate;
            System.out.printf("%s verified with APK Signature Scheme v2%n", new File(path).getName());
        }
    }
}
