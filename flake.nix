{
  description = "Better Start — fast, private, keyboard-first start page";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs = { self, nixpkgs }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" "x86_64-darwin" "aarch64-darwin" ];
      forAllSystems = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
      version = "2.0.0";
    in {
      packages = forAllSystems (pkgs:
        let
          source = pkgs.lib.cleanSourceWith {
            src = ./.;
            filter = path: type:
              let name = builtins.baseNameOf path; in
              !(builtins.elem name [
                ".git" "node_modules" "dist" "artifacts" "test-results" "playwright-report"
                ".direnv" "result" ".DS_Store"
              ]);
          };
          web = pkgs.stdenvNoCC.mkDerivation {
            pname = "better-start-web";
            inherit version;
            src = source;
            nativeBuildInputs = [ pkgs.nodejs_24 ];
            buildPhase = ''
              runHook preBuild
              node scripts/build.mjs web
              runHook postBuild
            '';
            installPhase = ''
              runHook preInstall
              mkdir -p $out
              cp -r dist/web/. $out/
              runHook postInstall
            '';
            meta = with pkgs.lib; {
              description = "Static standalone build of Better Start";
              longDescription = "Fast, private, keyboard-first browser start page built with zero runtime dependencies.";
              homepage = "https://github.com/omerdduran/better-start";
              license = licenses.mit;
              platforms = platforms.all;
            };
          };
        in {
          inherit web;
          default = web;
        });

      checks = forAllSystems (pkgs: {
        web = self.packages.${pkgs.system}.web;
      });

      devShells = forAllSystems (pkgs: {
        default = pkgs.mkShell {
          packages = [
            pkgs.nodejs_24
            pkgs.git
            pkgs.jq
            pkgs.curl
            pkgs.caddy
          ];
          shellHook = ''
            echo "Better Start dev shell (Node $(node --version)) — run: npm ci && npm run verify"
          '';
        };
      });

      formatter = forAllSystems (pkgs: pkgs.nixfmt-rfc-style);
    };
}
